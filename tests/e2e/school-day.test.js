// End-to-end: one full (made-up) school day through the real emulators:
// blocking sign-in functions, callables, the change trigger, and security rules.
// Run with: npm run test:e2e
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { initializeApp as initAdmin } from "firebase-admin/app";
import { getFirestore as adminFirestore } from "firebase-admin/firestore";
import { deleteApp, initializeApp } from "firebase/app";
import { GoogleAuthProvider, connectAuthEmulator, getAuth, signInWithCredential } from "firebase/auth";
import {
  addDoc, collection, connectFirestoreEmulator, doc, getDoc, getFirestore, runTransaction,
  serverTimestamp, setDoc, terminate, updateDoc,
} from "firebase/firestore";
import { connectFunctionsEmulator, getFunctions, httpsCallable } from "firebase/functions";

const PROJECT = "demo-mot-carline";
const cfg = JSON.parse(readFileSync("firebase.test.json", "utf8")).emulators;
const S = "schools/mot";
const DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const D = `${S}/days/${DATE}`;

process.env.FIRESTORE_EMULATOR_HOST ??= `127.0.0.1:${cfg.firestore.port}`;
const admin = adminFirestore(initAdmin({ projectId: PROJECT }));
const apps = [];

/** A signed-in client, like a staff member's phone. */
async function staffClient(email) {
  const app = initializeApp({ apiKey: "demo-api-key", projectId: PROJECT, authDomain: `${PROJECT}.firebaseapp.com` }, email);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://127.0.0.1:${cfg.auth.port}`, { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, "127.0.0.1", cfg.firestore.port);
  const fns = getFunctions(app, "us-east1");
  connectFunctionsEmulator(fns, "127.0.0.1", cfg.functions.port);
  // The Auth emulator accepts an unsigned JSON "Google ID token".
  const cred = GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true }));
  const { user } = await signInWithCredential(auth, cred);
  return { uid: user.uid, db, call: (name, data) => httpsCallable(fns, name, { timeout: 60_000 })(data).then((r) => r.data) };
}

async function waitFor(check, what, ms = 15_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for: ${what}`);
}

// Mirrors web/src/data/actions.ts confirmHandoff (online path).
async function confirmHandoff(client, studentId, familyId, otherIds) {
  await runTransaction(client.db, async (tx) => {
    const ref = doc(client.db, `${D}/pickups/${studentId}`);
    const p = await tx.get(ref);
    if (p.get("status") === "picked_up") throw new Error("already-released");
    const others = await Promise.all(otherIds.map((id) => tx.get(doc(client.db, `${D}/pickups/${id}`))));
    const qRef = doc(client.db, `${D}/queue/${familyId}`);
    const q = await tx.get(qRef);
    tx.update(ref, { status: "picked_up", confirmedBy: client.uid, confirmedAt: serverTimestamp() });
    if (others.every((o) => o.get("status") === "picked_up") && q.get("status") !== "picked_up") {
      tx.update(qRef, { status: "picked_up", statusUpdatedBy: client.uid, statusUpdatedAt: serverTimestamp() });
    }
  });
}

const ROSTER = [
  "family_id,student_id,student_name,grade,homeroom,default_mode,guardians,car_number,home_address",
  "H1,S1,Test Ava,K,K-A,car,Test Parent One,,1 Fake St",
  "H2,S2,Test Ben,4,4-B,car,Test Parent Two,,2 Fake St",
  "H2,S3,Test Cy,7,7-A,car,Test Parent Two,,2 Fake St",
  "H3,S4,Test Dee,2,2-C,walker,,,3 Fake St",
].join("\n");

let A, O, G, SC;

beforeAll(async () => {
  await fetch(`http://127.0.0.1:${cfg.auth.port}/emulator/v1/projects/${PROJECT}/accounts`, { method: "DELETE" });
  await admin.recursiveDelete(admin.doc(S));
  await admin.doc(S).set({ name: "MOT (e2e)", timezone: "America/New_York", cutoff: "14:00" });
  for (const [email, role] of [["admin@mot.test", "admin"], ["office@mot.test", "office"], ["gym@mot.test", "gym"], ["scanner@mot.test", "scanner"]]) {
    await admin.doc(`${S}/staffInvites/${email}`).set({ role, name: `E2E ${role}`, invitedBy: "e2e" });
  }
  [A, O, G, SC] = await Promise.all(["admin", "office", "gym", "scanner"].map((r) => staffClient(`${r}@mot.test`)));
}, 60_000);

afterAll(async () => {
  for (const app of apps) { await terminate(getFirestore(app)).catch(() => {}); await deleteApp(app).catch(() => {}); }
});

describe("a full school day", () => {
  test("invited staff got their roles; outsiders can't sign in", async () => {
    expect((await getDoc(doc(SC.db, `${S}/staff/${SC.uid}`))).get("role")).toBe("scanner");
    await expect(staffClient("someone@gmail.com")).rejects.toThrow();
    await expect(staffClient("uninvited@mot.test")).rejects.toThrow();
  });

  test("roster import: non-admins refused; check-only writes nothing; import assigns cars and tags", async () => {
    await expect(O.call("importRoster", { csv: ROSTER })).rejects.toThrow(/admin/i);
    const check = await A.call("importRoster", { csv: ROSTER, commit: false });
    expect(check.errorCount).toBe(0);
    expect(check.ignoredColumns).toEqual(["home_address"]);
    expect((await admin.collection(`${S}/families`).get()).size).toBe(0);

    const done = await A.call("importRoster", { csv: ROSTER, commit: true });
    expect(done.committed).toBe(true);
    const h1 = (await admin.doc(`${S}/families/H1`).get()).data();
    expect(h1.carNumber).toBe(1);
    expect(h1.tagCode).toMatch(/^MOT-1-[A-Za-z0-9]{8}$/);
    expect((await admin.doc(`${S}/tags/${h1.tagCode}`).get()).get("familyId")).toBe("H1");
    expect((await admin.doc(`${S}/students/S1`).get()).data()).not.toHaveProperty("home_address");
  });

  test("morning setup creates today's plan (and is safe to run twice)", async () => {
    const r1 = await A.call("runDayJob", { action: "setup" });
    expect(r1).toMatchObject({ dayCreated: true, pickupsCreated: 4 });
    const r2 = await A.call("runDayJob", { action: "setup" });
    expect(r2).toMatchObject({ dayCreated: false, pickupsCreated: 0 });
    const cutoff = (await admin.doc(D).get()).get("cutoffAt").toDate();
    expect(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }).format(cutoff)).toBe("2:00 PM");
    // The test can run at any hour; pretend it's morning so changes are still open.
    await admin.doc(D).update({ cutoffAt: new Date(Date.now() + 3600_000) });
  });

  test("office change: Cy goes home in car 1 today; the trigger updates the plan", async () => {
    await addDoc(collection(O.db, `${D}/changes`), {
      studentId: "S3", newMode: "car", newFamilyId: "H1", note: "Going with Ava's family", requestedBy: O.uid, createdAt: serverTimestamp(),
    });
    await waitFor(async () => (await admin.doc(`${D}/pickups/S3`).get()).get("plannedFamilyId") === "H1", "change applied to pickup");
    expect((await admin.doc(`${D}/pickups/S3`).get()).data()).toMatchObject({ mode: "car", changeNote: "Going with Ava's family" });
  });

  test("scan car 1 (double scan rejected), gym sends out, handoff releases both kids, car done", async () => {
    const entry = { familyId: "H1", carNumber: 1, scannedAt: serverTimestamp(), scannedBy: SC.uid, status: "called", source: "qr" };
    await setDoc(doc(SC.db, `${D}/queue/H1`), entry);
    await expect(setDoc(doc(SC.db, `${D}/queue/H1`), entry)).rejects.toThrow();

    await updateDoc(doc(G.db, `${D}/queue/H1`), { status: "walking", statusUpdatedBy: G.uid, statusUpdatedAt: serverTimestamp() });

    await confirmHandoff(SC, "S1", "H1", ["S3"]);
    await expect(confirmHandoff(G, "S1", "H1", ["S3"])).rejects.toThrow(/already-released/);
    await confirmHandoff(G, "S3", "H1", ["S1"]);

    expect((await admin.doc(`${D}/queue/H1`).get()).get("status")).toBe("picked_up");
    expect((await admin.doc(`${D}/pickups/S3`).get()).get("confirmedBy")).toBe(G.uid);
  });

  test("can't release Ben: his car (2) was never scanned", async () => {
    await expect(confirmHandoff(SC, "S2", "H2", [])).rejects.toThrow();
  });

  test("2 PM lock: office can no longer make changes", async () => {
    expect(await A.call("runDayJob", { action: "lock" })).toEqual({ result: "locked" });
    await expect(addDoc(collection(O.db, `${D}/changes`), {
      studentId: "S2", newMode: "walker", requestedBy: O.uid, createdAt: serverTimestamp(),
    })).rejects.toThrow();
  });

  test("4 PM close-out flags Ben, writes the log; a late pickup is recorded and the log rebuilt", async () => {
    const res = await A.call("runDayJob", { action: "close" });
    expect(res).toEqual({ closed: true, notPickedUp: ["S2"] });
    let log = (await admin.doc(`${S}/logs/${DATE}`).get()).data();
    expect(log.counts).toMatchObject({ carRiders: 3, pickedUp: 2, notPickedUp: 1, cars: 1, changes: 1 });
    expect(log.pickups.find((p) => p.studentId === "S1").confirmedBy.name).toBe("E2E scanner");

    // Scanning is off after close.
    await expect(setDoc(doc(SC.db, `${D}/queue/H2`), { familyId: "H2", carNumber: 2, scannedAt: serverTimestamp(), scannedBy: SC.uid, status: "called", source: "manual" })).rejects.toThrow();

    await updateDoc(doc(A.db, `${D}/pickups/S2`), { status: "picked_up", late: true, confirmedBy: A.uid, confirmedAt: serverTimestamp() });
    await A.call("runDayJob", { action: "rebuildLog" });
    log = (await admin.doc(`${S}/logs/${DATE}`).get()).data();
    expect(log.counts.notPickedUp).toBe(0);
  });
});
