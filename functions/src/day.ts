// Daily lifecycle: 6 AM setup -> 2 PM lock -> 4 PM close-out + log.
// Every function here is safe to run twice (retries, or an admin pressing the
// button after the schedule already ran): a second run changes nothing.
import { FieldValue, Timestamp, type Firestore } from "firebase-admin/firestore";
import { loadSchool, paths } from "./config.js";
import { zonedInstant } from "./time.js";

const ALREADY_EXISTS = 6;

export interface SetupResult { dayCreated: boolean; pickupsCreated: number; students: number }

/**
 * Create days/{date} and one pickups/{studentId} per student, copied from the
 * student's defaultMode. Uses create(), never set(): an existing pickup (which may
 * already hold a same-day change or a confirmed handoff) is never overwritten.
 * Re-running also fills in pickups for students added since the first run.
 */
export async function setupDay(db: Firestore, schoolId: string, date: string): Promise<SetupResult> {
  const school = await loadSchool(db, schoolId);
  const cutoffAt = Timestamp.fromDate(zonedInstant(date, school.cutoff, school.timezone));

  const students = await db.collection(`schools/${schoolId}/students`).get();
  let pickupsCreated = 0;
  const writer = db.bulkWriter();
  writer.onWriteError((err) => err.code !== ALREADY_EXISTS && err.failedAttempts < 5);
  for (const s of students.docs) {
    const mode = s.get("defaultMode");
    writer
      .create(db.doc(`${paths.pickups(schoolId, date)}/${s.id}`), {
        mode,
        plannedFamilyId: mode === "car" ? s.get("familyId") : null,
        status: "pending",
      })
      .then(() => { pickupsCreated++; })
      .catch((err) => { if (err.code !== ALREADY_EXISTS) throw err; });
  }
  await writer.close();

  // Day doc last: the app treats "day exists" as "ready", so pickups come first.
  let dayCreated = false;
  try {
    await db.doc(paths.day(schoolId, date)).create({
      status: "open",
      cutoff: school.cutoff,
      cutoffAt,
      timezone: school.timezone,
      setupAt: FieldValue.serverTimestamp(),
    });
    dayCreated = true;
  } catch (err) {
    if ((err as { code?: number }).code !== ALREADY_EXISTS) throw err;
  }
  return { dayCreated, pickupsCreated, students: students.size };
}

/** open -> locked. No-op if already locked/closed or the day doesn't exist. */
export async function lockDay(db: Firestore, schoolId: string, date: string): Promise<"locked" | "unchanged" | "missing"> {
  const ref = db.doc(paths.day(schoolId, date));
  return db.runTransaction(async (tx) => {
    const day = await tx.get(ref);
    if (!day.exists) return "missing";
    if (day.get("status") !== "open") return "unchanged";
    tx.update(ref, { status: "locked", lockedAt: FieldValue.serverTimestamp() });
    return "locked";
  });
}

export interface CloseResult { closed: boolean; notPickedUp: string[] }

/**
 * Close the day FIRST (the rules then reject further dismissal writes), then flag
 * every car rider still pending as not_picked_up, then write the log.
 */
export async function closeOutDay(db: Firestore, schoolId: string, date: string): Promise<CloseResult> {
  const dayRef = db.doc(paths.day(schoolId, date));
  const closed = await db.runTransaction(async (tx) => {
    const day = await tx.get(dayRef);
    if (!day.exists) return null;
    if (day.get("status") !== "closed") {
      tx.update(dayRef, { status: "closed", closedAt: FieldValue.serverTimestamp() });
    }
    return true;
  });
  if (!closed) return { closed: false, notPickedUp: [] };

  const pending = await db.collection(paths.pickups(schoolId, date))
    .where("mode", "==", "car").where("status", "==", "pending").get();
  const batch = db.batch();
  for (const p of pending.docs) {
    batch.update(p.ref, { status: "not_picked_up", flaggedAt: FieldValue.serverTimestamp() });
  }
  await batch.commit();

  // Count every unresolved car rider (including ones flagged by an earlier run).
  const flagged = await db.collection(paths.pickups(schoolId, date)).where("status", "==", "not_picked_up").get();
  const notPickedUp = flagged.docs.map((d) => d.id);
  await dayRef.update({ notPickedUpCount: notPickedUp.length });
  await buildDayLog(db, schoolId, date);
  return { closed: true, notPickedUp };
}

const tsIso = (v: unknown) => (v instanceof Timestamp ? v.toDate().toISOString() : null);

/**
 * Archive the day into logs/{date}: every pickup (who confirmed, when), every car
 * in the queue, every same-day change. Staff are stored by name as well as uid so
 * the log stays readable after someone leaves. Rebuilding replaces the log.
 */
export async function buildDayLog(db: Firestore, schoolId: string, date: string): Promise<void> {
  const [day, pickups, queue, changes, staff] = await Promise.all([
    db.doc(paths.day(schoolId, date)).get(),
    db.collection(paths.pickups(schoolId, date)).get(),
    db.collection(paths.queue(schoolId, date)).orderBy("scannedAt").get(),
    db.collection(paths.changes(schoolId, date)).orderBy("createdAt").get(),
    db.collection(`schools/${schoolId}/staff`).get(),
  ]);
  if (!day.exists) return;
  const names = new Map(staff.docs.map((s) => [s.id, s.get("name") as string]));
  const who = (uid: unknown) => (typeof uid === "string" ? { uid, name: names.get(uid) ?? "(former staff)" } : null);

  const pickupRows = pickups.docs.map((p) => ({
    studentId: p.id,
    mode: p.get("mode"),
    plannedFamilyId: p.get("plannedFamilyId") ?? null,
    status: p.get("status"),
    confirmedAt: tsIso(p.get("confirmedAt")),
    confirmedBy: who(p.get("confirmedBy")),
    changed: p.get("lastChangeId") != null,
    late: p.get("late") === true,
  }));
  const carRiders = pickupRows.filter((p) => p.mode === "car");

  await db.doc(paths.log(schoolId, date)).set({
    date,
    builtAt: FieldValue.serverTimestamp(),
    dayStatus: day.get("status"),
    counts: {
      students: pickupRows.length,
      carRiders: carRiders.length,
      pickedUp: carRiders.filter((p) => p.status === "picked_up").length,
      notPickedUp: carRiders.filter((p) => p.status === "not_picked_up").length,
      cars: queue.size,
      changes: changes.size,
    },
    pickups: pickupRows,
    queue: queue.docs.map((q) => ({
      familyId: q.id,
      carNumber: q.get("carNumber"),
      scannedAt: tsIso(q.get("scannedAt")),
      scannedBy: who(q.get("scannedBy")),
      source: q.get("source"),
      status: q.get("status"),
      statusUpdatedAt: tsIso(q.get("statusUpdatedAt")),
    })),
    changes: changes.docs.map((c) => ({
      changeId: c.id,
      studentId: c.get("studentId"),
      newMode: c.get("newMode"),
      newFamilyId: c.get("newFamilyId") ?? null,
      note: c.get("note") ?? null,
      requestedBy: who(c.get("requestedBy")),
      createdAt: tsIso(c.get("createdAt")),
    })),
  });
}

/**
 * Retention: delete every day (with its queue/pickups/changes) and log dated
 * before `beforeDate`, unless the school opted to keep history.
 */
export async function purgeBefore(db: Firestore, schoolId: string, beforeDate: string): Promise<{ days: number; logs: number } | "kept"> {
  const school = await loadSchool(db, schoolId);
  if (school.keepHistory) return "kept";
  let days = 0;
  let logs = 0;
  for (const d of (await db.collection(`schools/${schoolId}/days`).listDocuments())) {
    if (d.id < beforeDate) { await db.recursiveDelete(d); days++; }
  }
  for (const l of (await db.collection(`schools/${schoolId}/logs`).listDocuments())) {
    if (l.id < beforeDate) { await l.delete(); logs++; }
  }
  return { days, logs };
}
