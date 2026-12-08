import { beforeEach, describe, expect, test } from "vitest";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { buildDayLog, closeOutDay, lockDay, purgeBefore, setupDay } from "../src/day.js";
import { applyChange } from "../src/changes.js";
import { SCHOOL, resetSchool, seedRoster, testDb } from "./helpers.js";

const db = testDb();
const DATE = "2026-12-07";
const day = () => db.doc(`schools/${SCHOOL}/days/${DATE}`);
const pickup = (id: string) => db.doc(`schools/${SCHOOL}/days/${DATE}/pickups/${id}`);

beforeEach(async () => {
  await resetSchool(db);
  await seedRoster(db);
});

describe("morning setup", () => {
  test("creates the day with a New York 2 PM cutoff and one pickup per student", async () => {
    const res = await setupDay(db, SCHOOL, DATE);
    expect(res).toEqual({ dayCreated: true, pickupsCreated: 4, students: 4 });
    const d = (await day().get()).data()!;
    expect(d.status).toBe("open");
    expect((d.cutoffAt as Timestamp).toDate().toISOString()).toBe("2026-12-07T19:00:00.000Z");
    expect((await pickup("s1").get()).data()).toEqual({ mode: "car", plannedFamilyId: "fam-a", status: "pending" });
    expect((await pickup("s3").get()).data()).toEqual({ mode: "bus", plannedFamilyId: null, status: "pending" });
  });

  test("running twice changes nothing, and never overwrites a confirmed handoff", async () => {
    await setupDay(db, SCHOOL, DATE);
    await pickup("s1").update({ status: "picked_up", confirmedBy: "conf1" });
    const again = await setupDay(db, SCHOOL, DATE);
    expect(again).toEqual({ dayCreated: false, pickupsCreated: 0, students: 4 });
    expect((await pickup("s1").get()).get("status")).toBe("picked_up");
  });

  test("a re-run fills in students added after the first run", async () => {
    await setupDay(db, SCHOOL, DATE);
    await db.doc(`schools/${SCHOOL}/students/s5`).set({ name: "New", grade: "3", homeroom: "3-A", familyId: "fam-c", defaultMode: "walker" });
    expect((await setupDay(db, SCHOOL, DATE)).pickupsCreated).toBe(1);
  });
});

describe("2 PM lock", () => {
  test("open -> locked once; later runs and missing days are no-ops", async () => {
    expect(await lockDay(db, SCHOOL, DATE)).toBe("missing");
    await setupDay(db, SCHOOL, DATE);
    expect(await lockDay(db, SCHOOL, DATE)).toBe("locked");
    expect(await lockDay(db, SCHOOL, DATE)).toBe("unchanged");
    expect((await day().get()).get("status")).toBe("locked");
  });
});

describe("same-day changes", () => {
  const addChange = (id: string, data: Record<string, unknown>) =>
    db.doc(`schools/${SCHOOL}/days/${DATE}/changes/${id}`).set({ requestedBy: "office1", ...data });

  beforeEach(() => setupDay(db, SCHOOL, DATE).then(() => undefined));

  test("'going with grandma' moves the child to another family's car and marks it changed", async () => {
    await addChange("c1", { studentId: "s1", newMode: "car", newFamilyId: "fam-c", note: "Going with grandma", createdAt: Timestamp.now() });
    expect(await applyChange(db, SCHOOL, DATE, "c1")).toBe("applied");
    expect((await pickup("s1").get()).data()).toMatchObject({ mode: "car", plannedFamilyId: "fam-c", lastChangeId: "c1", changeNote: "Going with grandma", status: "pending" });
  });

  test("walker today clears the planned car", async () => {
    await addChange("c1", { studentId: "s1", newMode: "walker", createdAt: Timestamp.now() });
    await applyChange(db, SCHOOL, DATE, "c1");
    expect((await pickup("s1").get()).data()).toMatchObject({ mode: "walker", plannedFamilyId: null });
  });

  test("a redelivered trigger is a no-op", async () => {
    await addChange("c1", { studentId: "s1", newMode: "walker", createdAt: Timestamp.now() });
    await applyChange(db, SCHOOL, DATE, "c1");
    expect(await applyChange(db, SCHOOL, DATE, "c1")).toBe("duplicate");
  });

  test("an older change delivered after a newer one is ignored", async () => {
    await addChange("old", { studentId: "s1", newMode: "bus", createdAt: Timestamp.fromMillis(Date.now() - 60_000) });
    await addChange("new", { studentId: "s1", newMode: "walker", createdAt: Timestamp.now() });
    await applyChange(db, SCHOOL, DATE, "new");
    expect(await applyChange(db, SCHOOL, DATE, "old")).toBe("stale");
    expect((await pickup("s1").get()).get("mode")).toBe("walker");
  });

  test("never changes a child who was already released", async () => {
    await pickup("s1").update({ status: "picked_up" });
    await addChange("c1", { studentId: "s1", newMode: "walker", createdAt: Timestamp.now() });
    expect(await applyChange(db, SCHOOL, DATE, "c1")).toBe("already-released");
    expect((await pickup("s1").get()).get("mode")).toBe("car");
  });
});

describe("4 PM close-out and log", () => {
  beforeEach(async () => {
    await setupDay(db, SCHOOL, DATE);
    await db.doc(`schools/${SCHOOL}/days/${DATE}/queue/fam-a`).set({ familyId: "fam-a", carNumber: 1, scannedAt: FieldValue.serverTimestamp(), scannedBy: "conf1", status: "picked_up", source: "qr" });
    await pickup("s1").update({ status: "picked_up", confirmedBy: "conf1", confirmedAt: FieldValue.serverTimestamp() });
    await pickup("s2").update({ status: "picked_up", confirmedBy: "conf1", confirmedAt: FieldValue.serverTimestamp() });
  });

  test("closes the day, flags car riders not picked up (not bus riders), writes the log", async () => {
    const res = await closeOutDay(db, SCHOOL, DATE);
    expect(res).toEqual({ closed: true, notPickedUp: ["s4"] });
    expect((await day().get()).data()).toMatchObject({ status: "closed", notPickedUpCount: 1 });
    expect((await pickup("s4").get()).get("status")).toBe("not_picked_up");
    expect((await pickup("s3").get()).get("status")).toBe("pending"); // bus: not tracked here

    const log = (await db.doc(`schools/${SCHOOL}/logs/${DATE}`).get()).data()!;
    expect(log.counts).toMatchObject({ students: 4, carRiders: 3, pickedUp: 2, notPickedUp: 1, cars: 1 });
    const s1 = log.pickups.find((p: { studentId: string }) => p.studentId === "s1");
    expect(s1.confirmedBy).toEqual({ uid: "conf1", name: "Gym Person" });
    expect(s1.confirmedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(log.queue[0]).toMatchObject({ familyId: "fam-a", carNumber: 1, scannedBy: { uid: "conf1", name: "Gym Person" } });
  });

  test("running close-out twice gives the same result", async () => {
    await closeOutDay(db, SCHOOL, DATE);
    expect(await closeOutDay(db, SCHOOL, DATE)).toEqual({ closed: true, notPickedUp: ["s4"] });
  });

  test("a late pickup recorded after close shows up when the log is rebuilt", async () => {
    await closeOutDay(db, SCHOOL, DATE);
    await pickup("s4").update({ status: "picked_up", late: true, confirmedBy: "conf1", confirmedAt: FieldValue.serverTimestamp() });
    await buildDayLog(db, SCHOOL, DATE);
    const log = (await db.doc(`schools/${SCHOOL}/logs/${DATE}`).get()).data()!;
    expect(log.counts.notPickedUp).toBe(0);
    expect(log.pickups.find((p: { studentId: string }) => p.studentId === "s4").late).toBe(true);
  });
});

describe("retention", () => {
  test("deletes older days and logs, keeps newer ones", async () => {
    await setupDay(db, SCHOOL, "2026-05-01");
    await setupDay(db, SCHOOL, DATE);
    await db.doc(`schools/${SCHOOL}/logs/2026-05-01`).set({ x: 1 });
    expect(await purgeBefore(db, SCHOOL, "2026-07-01")).toEqual({ days: 1, logs: 1 });
    expect((await db.collection(`schools/${SCHOOL}/days/2026-05-01/pickups`).get()).size).toBe(0);
    expect((await day().get()).exists).toBe(true);
  });

  test("keeps everything when the school asked to keep history", async () => {
    await db.doc(`schools/${SCHOOL}`).update({ keepHistory: true });
    await setupDay(db, SCHOOL, "2026-05-01");
    expect(await purgeBefore(db, SCHOOL, "2026-07-01")).toBe("kept");
  });
});
