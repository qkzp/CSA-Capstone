// Firestore security rules tests. Run with: npm run test:rules
// All data here is made up. Never put real student data in tests.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, test } from "vitest";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";

const S = "schools/mot";
const TODAY = "2026-12-07";
const D = `${S}/days/${TODAY}`;

let env;

const hourFromNow = () => Timestamp.fromMillis(Date.now() + 3600_000);
const hourAgo = () => Timestamp.fromMillis(Date.now() - 3600_000);

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-mot-carline",
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
  });
});

afterAll(async () => {
  await env?.cleanup();
});

async function seed({ dayStatus = "open", cutoffAt = hourFromNow() } = {}) {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const put = (path, data) => setDoc(doc(db, path), data);
    await put(S, { name: "MOT (test)", timezone: "America/New_York", cutoff: "14:00" });
    for (const [uid, role, status] of [
      ["admin1", "admin", "active"],
      ["office1", "office", "active"],
      ["gym1", "gym", "active"],
      ["scan1", "scanner", "active"],
      ["gone1", "gym", "disabled"],
    ]) {
      await put(`${S}/staff/${uid}`, { name: uid, email: `${uid}@mot.test`, role, status });
    }
    await put(`${S}/families/fam42`, {
      carNumber: 42, tagCode: "MOT-42-x7Kp9QzA", guardians: ["Pat Test"], studentIds: ["stu1", "stu2"],
    });
    await put(`${S}/families/fam7`, {
      carNumber: 7, tagCode: "MOT-7-a1B2c3D4", guardians: ["Sam Test"], studentIds: ["stu3"],
    });
    await put(`${S}/students/stu1`, { name: "Ava Test", grade: "K", homeroom: "K-A", familyId: "fam42", defaultMode: "car" });
    await put(`${S}/students/stu2`, { name: "Ben Test", grade: "6", homeroom: "6-B", familyId: "fam42", defaultMode: "car" });
    await put(`${S}/students/stu3`, { name: "Cy Test", grade: "3", homeroom: "3-A", familyId: "fam7", defaultMode: "car" });
    await put(`${S}/tags/MOT-42-x7Kp9QzA`, { familyId: "fam42", carNumber: 42 });
    await put(`${S}/carNumbers/42`, { familyId: "fam42" });
    await put(D, { status: dayStatus, cutoff: "14:00", cutoffAt });
    await put(`${D}/pickups/stu1`, { mode: "car", plannedFamilyId: "fam42", status: "pending" });
    await put(`${D}/pickups/stu3`, { mode: "car", plannedFamilyId: "fam7", status: "pending" });
    await put(`${S}/logs/2026-12-04`, { summary: "test" });
  });
}

const as = (uid) => env.authenticatedContext(uid, { email: `${uid}@mot.test`, email_verified: true }).firestore();
const anon = () => env.unauthenticatedContext().firestore();

const queueEntry = (uid, over = {}) => ({
  familyId: "fam42", carNumber: 42, scannedAt: serverTimestamp(), scannedBy: uid, status: "called", source: "qr", ...over,
});

async function putQueue(status) {
  await env.withSecurityRulesDisabled((ctx) =>
    setDoc(doc(ctx.firestore(), `${D}/queue/fam42`), { familyId: "fam42", carNumber: 42, scannedAt: Timestamp.now(), scannedBy: "scan1", status, source: "qr" }),
  );
}

const statusUpdate = (uid, status) => ({ status, statusUpdatedBy: uid, statusUpdatedAt: serverTimestamp() });

// ---------------------------------------------------------------------------

describe("who can read anything at all", () => {
  beforeEach(() => seed());

  test("signed-out users read nothing", async () => {
    await assertFails(getDoc(doc(anon(), `${S}/students/stu1`)));
    await assertFails(getDoc(doc(anon(), S)));
  });

  test("signed-in but not staff reads nothing", async () => {
    await assertFails(getDoc(doc(as("stranger"), `${S}/students/stu1`)));
    await assertFails(getDocs(collection(as("stranger"), `${S}/families`)));
  });

  test("disabled staff read nothing (revocation is immediate)", async () => {
    await assertFails(getDoc(doc(as("gone1"), `${S}/students/stu1`)));
    await assertFails(getDocs(collection(as("gone1"), `${D}/queue`)));
  });

  test("every active role reads the roster and today's data", async () => {
    for (const uid of ["admin1", "office1", "gym1", "scan1"]) {
      const db = as(uid);
      await assertSucceeds(getDocs(collection(db, `${S}/students`)));
      await assertSucceeds(getDocs(collection(db, `${S}/families`)));
      await assertSucceeds(getDoc(doc(db, D)));
      await assertSucceeds(getDocs(collection(db, `${D}/queue`)));
      await assertSucceeds(getDocs(collection(db, `${D}/pickups`)));
    }
  });
});

describe("staff records and invites", () => {
  beforeEach(() => seed());

  test("staff read their own record; only admin reads others", async () => {
    await assertSucceeds(getDoc(doc(as("gym1"), `${S}/staff/gym1`)));
    await assertSucceeds(getDoc(doc(as("gone1"), `${S}/staff/gone1`))); // so the app can say "disabled"
    await assertFails(getDoc(doc(as("gym1"), `${S}/staff/office1`)));
    await assertFails(getDocs(collection(as("office1"), `${S}/staff`)));
    await assertSucceeds(getDocs(collection(as("admin1"), `${S}/staff`)));
  });

  test("nobody can create a staff record directly (only the onboarding function)", async () => {
    await assertFails(setDoc(doc(as("admin1"), `${S}/staff/new1`), { name: "x", email: "x@mot.test", role: "gym", status: "active" }));
    await assertFails(setDoc(doc(as("stranger"), `${S}/staff/stranger`), { name: "x", email: "x@mot.test", role: "admin", status: "active" }));
  });

  test("non-admins cannot change their own role", async () => {
    await assertFails(updateDoc(doc(as("gym1"), `${S}/staff/gym1`), { role: "admin" }));
  });

  test("admin can change another person's role or disable them, but not themself", async () => {
    await assertSucceeds(updateDoc(doc(as("admin1"), `${S}/staff/gym1`), { role: "scanner" }));
    await assertSucceeds(updateDoc(doc(as("admin1"), `${S}/staff/office1`), { status: "disabled" }));
    await assertFails(updateDoc(doc(as("admin1"), `${S}/staff/gym1`), { role: "superuser" }));
    await assertFails(updateDoc(doc(as("admin1"), `${S}/staff/gym1`), { email: "other@mot.test" }));
    await assertFails(updateDoc(doc(as("admin1"), `${S}/staff/admin1`), { status: "disabled" }));
  });

  test("only admin writes invites, with valid role and honest audit fields", async () => {
    const invite = (uid, over = {}) => ({ role: "gym", name: "New Gym", invitedBy: uid, createdAt: serverTimestamp(), ...over });
    await assertSucceeds(setDoc(doc(as("admin1"), `${S}/staffInvites/new.gym@mot.test`), invite("admin1")));
    await assertFails(setDoc(doc(as("office1"), `${S}/staffInvites/x@mot.test`), invite("office1")));
    await assertFails(setDoc(doc(as("admin1"), `${S}/staffInvites/Upper@mot.test`), invite("admin1")));
    await assertFails(setDoc(doc(as("admin1"), `${S}/staffInvites/y@mot.test`), invite("admin1", { role: "parent" })));
    await assertFails(setDoc(doc(as("admin1"), `${S}/staffInvites/z@mot.test`), invite("someoneElse")));
    await assertFails(getDocs(collection(as("gym1"), `${S}/staffInvites`)));
  });
});

describe("roster writes", () => {
  beforeEach(() => seed());

  const student = { name: "New Kid", grade: "2", homeroom: "2-A", familyId: "fam42", defaultMode: "walker" };

  test("only admin edits students and families", async () => {
    await assertSucceeds(setDoc(doc(as("admin1"), `${S}/students/stu9`), student));
    for (const uid of ["office1", "gym1", "scan1"]) {
      await assertFails(setDoc(doc(as(uid), `${S}/students/stu9`), student));
      await assertFails(updateDoc(doc(as(uid), `${S}/families/fam42`), { carNumber: 43 }));
    }
  });

  test("admin writes are validated", async () => {
    const db = as("admin1");
    await assertFails(setDoc(doc(db, `${S}/students/bad1`), { ...student, defaultMode: "helicopter" }));
    await assertFails(setDoc(doc(db, `${S}/students/bad2`), { ...student, grade: "9" }));
    await assertFails(setDoc(doc(db, `${S}/students/bad3`), { ...student, ssn: "000-00-0000" }));
    await assertFails(updateDoc(doc(db, `${S}/families/fam42`), { carNumber: 101 }));
    await assertFails(updateDoc(doc(db, `${S}/families/fam42`), { tagCode: "42" }));
  });

  test("tags/carNumbers: staff can fetch one by exact code, only admin can list", async () => {
    await assertSucceeds(getDoc(doc(as("scan1"), `${S}/tags/MOT-42-x7Kp9QzA`)));
    await assertSucceeds(getDoc(doc(as("scan1"), `${S}/carNumbers/42`)));
    await assertFails(getDocs(collection(as("scan1"), `${S}/tags`)));
    await assertSucceeds(getDocs(collection(as("admin1"), `${S}/tags`)));
  });
});

describe("queue: scanning a car", () => {
  beforeEach(() => seed());

  test("scanner creates a 'called' entry for a real family", async () => {
    await assertSucceeds(setDoc(doc(as("scan1"), `${D}/queue/fam42`), queueEntry("scan1")));
  });

  test("a second scan of the same car is rejected (idempotent queue)", async () => {
    await assertSucceeds(setDoc(doc(as("scan1"), `${D}/queue/fam42`), queueEntry("scan1")));
    await assertFails(setDoc(doc(as("scan1"), `${D}/queue/fam42`), queueEntry("scan1")));
  });

  test("gym and office cannot create queue entries", async () => {
    await assertFails(setDoc(doc(as("gym1"), `${D}/queue/fam42`), queueEntry("gym1")));
    await assertFails(setDoc(doc(as("office1"), `${D}/queue/fam42`), queueEntry("office1")));
  });

  test("forged or inconsistent entries are rejected", async () => {
    const db = as("scan1");
    await assertFails(setDoc(doc(db, `${D}/queue/fam42`), queueEntry("scan1", { scannedBy: "gym1" })));
    await assertFails(setDoc(doc(db, `${D}/queue/fam42`), queueEntry("scan1", { scannedAt: Timestamp.fromMillis(0) })));
    await assertFails(setDoc(doc(db, `${D}/queue/fam42`), queueEntry("scan1", { carNumber: 7 })));
    await assertFails(setDoc(doc(db, `${D}/queue/fam42`), queueEntry("scan1", { status: "picked_up" })));
    await assertFails(setDoc(doc(db, `${D}/queue/fam7`), queueEntry("scan1"))); // doc ID != familyId
    await assertFails(setDoc(doc(db, `${D}/queue/famNope`), queueEntry("scan1", { familyId: "famNope" })));
  });

  test("no scans on a closed day, or a day that wasn't set up", async () => {
    await seed({ dayStatus: "closed" });
    await assertFails(setDoc(doc(as("scan1"), `${D}/queue/fam42`), queueEntry("scan1")));
    await assertFails(setDoc(doc(as("scan1"), `${S}/days/2026-12-08/queue/fam42`), queueEntry("scan1")));
  });

  test("scans still work after the 2 PM lock", async () => {
    await seed({ dayStatus: "locked", cutoffAt: hourAgo() });
    await assertSucceeds(setDoc(doc(as("scan1"), `${D}/queue/fam42`), queueEntry("scan1")));
  });
});

describe("queue: status changes", () => {
  beforeEach(() => seed());
  const q = (uid) => doc(as(uid), `${D}/queue/fam42`);

  test("gym: called -> walking -> called (undo)", async () => {
    await putQueue("called");
    await assertSucceeds(updateDoc(q("gym1"), statusUpdate("gym1", "walking")));
    await assertSucceeds(updateDoc(q("gym1"), statusUpdate("gym1", "called")));
  });

  test("scanner cannot move a car to walking", async () => {
    await putQueue("called");
    await assertFails(updateDoc(q("scan1"), statusUpdate("scan1", "walking")));
  });

  test("gym or scanner can mark picked_up; it is final", async () => {
    await putQueue("walking");
    await assertSucceeds(updateDoc(q("scan1"), statusUpdate("scan1", "picked_up")));
    await assertFails(updateDoc(q("gym1"), statusUpdate("gym1", "called")));
    await assertFails(updateDoc(q("gym1"), statusUpdate("gym1", "walking")));
  });

  test("office cannot change status; audit fields must be honest; other fields frozen", async () => {
    await putQueue("called");
    await assertFails(updateDoc(q("office1"), statusUpdate("office1", "walking")));
    await assertFails(updateDoc(q("gym1"), statusUpdate("scan1", "walking")));
    await assertFails(updateDoc(q("gym1"), { ...statusUpdate("gym1", "walking"), carNumber: 7 }));
    await assertFails(updateDoc(q("gym1"), { status: "teleported", statusUpdatedBy: "gym1", statusUpdatedAt: serverTimestamp() }));
  });

  test("only admin can delete a queue entry", async () => {
    await putQueue("picked_up");
    await assertFails(deleteDoc(q("gym1")));
    await assertSucceeds(deleteDoc(q("admin1")));
  });
});

describe("pickups: handoff confirmation", () => {
  beforeEach(() => seed());
  const confirm = (uid) => ({ status: "picked_up", confirmedBy: uid, confirmedAt: serverTimestamp() });

  test("cannot release a child whose car is not in the queue", async () => {
    await assertFails(updateDoc(doc(as("scan1"), `${D}/pickups/stu1`), confirm("scan1")));
  });

  test("scanner or gym confirms once; a second confirm is rejected", async () => {
    await putQueue("walking");
    await assertSucceeds(updateDoc(doc(as("scan1"), `${D}/pickups/stu1`), confirm("scan1")));
    await assertFails(updateDoc(doc(as("gym1"), `${D}/pickups/stu1`), confirm("gym1")));
  });

  test("office can't confirm; confirmedBy must be the caller; can't touch the plan", async () => {
    await putQueue("walking");
    await assertFails(updateDoc(doc(as("office1"), `${D}/pickups/stu1`), confirm("office1")));
    await assertFails(updateDoc(doc(as("gym1"), `${D}/pickups/stu1`), confirm("scan1")));
    await assertFails(updateDoc(doc(as("gym1"), `${D}/pickups/stu1`), { ...confirm("gym1"), plannedFamilyId: "fam7" }));
  });

  test("clients cannot create pickups (server does it each morning)", async () => {
    await assertFails(setDoc(doc(as("admin1"), `${D}/pickups/stu2`), { mode: "car", plannedFamilyId: "fam42", status: "pending" }));
  });
});

describe("same-day changes and the 2 PM lock", () => {
  const change = (uid, over = {}) => ({
    studentId: "stu1", newMode: "walker", requestedBy: uid, createdAt: serverTimestamp(), ...over,
  });
  const newChange = (uid) => doc(collection(as(uid), `${D}/changes`));

  test("office and admin can submit before the cutoff", async () => {
    await seed();
    await assertSucceeds(setDoc(newChange("office1"), change("office1")));
    await assertSucceeds(setDoc(newChange("admin1"), change("admin1", { newMode: "car", newFamilyId: "fam7", note: "Going with grandma" })));
  });

  test("gym and scanner cannot submit changes", async () => {
    await seed();
    await assertFails(setDoc(newChange("gym1"), change("gym1")));
    await assertFails(setDoc(newChange("scan1"), change("scan1")));
  });

  test("rejected after cutoffAt even if the lock function never ran", async () => {
    await seed({ dayStatus: "open", cutoffAt: hourAgo() });
    await assertFails(setDoc(newChange("office1"), change("office1")));
  });

  test("rejected once the day is locked", async () => {
    await seed({ dayStatus: "locked" });
    await assertFails(setDoc(newChange("office1"), change("office1")));
  });

  test("validation: car needs a real family; other modes must not name one; unknown student rejected", async () => {
    await seed();
    await assertFails(setDoc(newChange("office1"), change("office1", { newMode: "car" })));
    await assertFails(setDoc(newChange("office1"), change("office1", { newMode: "car", newFamilyId: "famNope" })));
    await assertFails(setDoc(newChange("office1"), change("office1", { newFamilyId: "fam7" })));
    await assertFails(setDoc(newChange("office1"), change("office1", { studentId: "ghost" })));
    await assertFails(setDoc(newChange("office1"), change("office1", { requestedBy: "admin1" })));
    await assertFails(setDoc(newChange("office1"), change("office1", { note: "x".repeat(201) })));
  });

  test("changes are append-only", async () => {
    await seed();
    const ref = newChange("office1");
    await assertSucceeds(setDoc(ref, change("office1")));
    await assertFails(updateDoc(doc(as("office1"), ref.path), { newMode: "bus" }));
    await assertFails(deleteDoc(doc(as("admin1"), ref.path)));
  });
});

describe("days and logs", () => {
  beforeEach(() => seed());

  test("only admin can override day status", async () => {
    await assertSucceeds(updateDoc(doc(as("admin1"), D), { status: "locked" }));
    await assertFails(updateDoc(doc(as("office1"), D), { status: "open" }));
    await assertFails(updateDoc(doc(as("admin1"), D), { status: "party" }));
    await assertFails(setDoc(doc(as("admin1"), `${S}/days/2026-12-09`), { status: "open" }));
  });

  test("logs: admin reads, nobody writes", async () => {
    await assertSucceeds(getDoc(doc(as("admin1"), `${S}/logs/2026-12-04`)));
    await assertFails(getDoc(doc(as("office1"), `${S}/logs/2026-12-04`)));
    await assertFails(setDoc(doc(as("admin1"), `${S}/logs/2026-12-05`), { summary: "fake" }));
  });
});

describe("late pickup after close-out", () => {
  const late = (uid) => ({ status: "picked_up", late: true, confirmedBy: uid, confirmedAt: serverTimestamp() });

  async function flag() {
    await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), `${D}/pickups/stu3`), { status: "not_picked_up" }));
  }

  test("admin can record a late pickup on a closed day", async () => {
    await seed({ dayStatus: "closed" });
    await flag();
    await assertSucceeds(updateDoc(doc(as("admin1"), `${D}/pickups/stu3`), late("admin1")));
  });

  test("not gym/scanner, not without late:true, not while the day is still open", async () => {
    await seed({ dayStatus: "closed" });
    await flag();
    await assertFails(updateDoc(doc(as("gym1"), `${D}/pickups/stu3`), late("gym1")));
    await assertFails(updateDoc(doc(as("admin1"), `${D}/pickups/stu3`), { status: "picked_up", confirmedBy: "admin1", confirmedAt: serverTimestamp() }));
    await seed({ dayStatus: "open" });
    await flag();
    await assertFails(updateDoc(doc(as("admin1"), `${D}/pickups/stu3`), late("admin1")));
  });
});

describe("school settings", () => {
  beforeEach(() => seed());
  test("admin can turn on keepHistory; others can't; unknown fields rejected", async () => {
    await assertSucceeds(updateDoc(doc(as("admin1"), S), { keepHistory: true }));
    await assertFails(updateDoc(doc(as("office1"), S), { keepHistory: true }));
    await assertFails(updateDoc(doc(as("admin1"), S), { keepHistory: "yes" }));
    await assertFails(updateDoc(doc(as("admin1"), S), { parentPortal: true }));
  });
});
