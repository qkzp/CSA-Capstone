import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

export const SCHOOL = "mot";

export function testDb(): Firestore {
  if (!process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error("Run via `npm run test:functions` so the Firestore emulator is up.");
  }
  if (!getApps().length) initializeApp({ projectId: "demo-mot-carline", storageBucket: "demo-mot-carline.appspot.com" });
  return getFirestore();
}

export async function resetSchool(db: Firestore) {
  await db.recursiveDelete(db.doc(`schools/${SCHOOL}`));
  await db.doc(`schools/${SCHOOL}`).set({ name: "Test", timezone: "America/New_York", cutoff: "14:00" });
}

/** Three made-up families; fam-b's child is a bus rider. */
export async function seedRoster(db: Firestore) {
  const s = (p: string) => db.doc(`schools/${SCHOOL}/${p}`);
  await Promise.all([
    s("families/fam-a").set({ carNumber: 1, tagCode: "MOT-1-aaaaaaaa", guardians: ["A"], studentIds: ["s1", "s2"] }),
    s("families/fam-b").set({ carNumber: 2, tagCode: "MOT-2-bbbbbbbb", guardians: ["B"], studentIds: ["s3"] }),
    s("families/fam-c").set({ carNumber: 3, tagCode: "MOT-3-cccccccc", guardians: ["C"], studentIds: ["s4"] }),
    s("students/s1").set({ name: "Kid One", grade: "K", homeroom: "K-A", familyId: "fam-a", defaultMode: "car" }),
    s("students/s2").set({ name: "Kid Two", grade: "5", homeroom: "5-A", familyId: "fam-a", defaultMode: "car" }),
    s("students/s3").set({ name: "Kid Three", grade: "2", homeroom: "2-A", familyId: "fam-b", defaultMode: "bus" }),
    s("students/s4").set({ name: "Kid Four", grade: "8", homeroom: "8-A", familyId: "fam-c", defaultMode: "car" }),
    s("staff/conf1").set({ name: "Gym Person", email: "g@mot.test", role: "gym", status: "active" }),
  ]);
}
