// Storage rules tests for student photos. Run with: npm run test:rules
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, test } from "vitest";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, setDoc } from "firebase/firestore";
import { getBytes, ref, uploadBytes } from "firebase/storage";

let env;
const PHOTO = "schools/mot/students/stu1/photo.jpg";
const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]); // tiny fake JPEG
const jpeg = { contentType: "image/jpeg" };

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-mot-carline",
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
    storage: { rules: readFileSync("storage.rules", "utf8") },
  });
});

afterAll(() => env?.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.clearStorage();
  await env.withSecurityRulesDisabled(async (ctx) => {
    for (const [uid, role, status] of [["admin1", "admin", "active"], ["gym1", "gym", "active"], ["gone1", "gym", "disabled"]]) {
      await setDoc(doc(ctx.firestore(), `schools/mot/staff/${uid}`), { name: uid, email: `${uid}@mot.test`, role, status });
    }
    await uploadBytes(ref(ctx.storage(), PHOTO), bytes, jpeg);
  });
});

const store = (uid) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).storage();

describe("student photos", () => {
  test("active staff can view; disabled, non-staff and signed-out cannot", async () => {
    await assertSucceeds(getBytes(ref(store("gym1"), PHOTO)));
    await assertFails(getBytes(ref(store("gone1"), PHOTO)));
    await assertFails(getBytes(ref(store("stranger"), PHOTO)));
    await assertFails(getBytes(ref(store(null), PHOTO)));
  });

  test("only admin uploads, only images, only the expected file name", async () => {
    await assertSucceeds(uploadBytes(ref(store("admin1"), "schools/mot/students/stu2/photo.jpg"), bytes, jpeg));
    await assertFails(uploadBytes(ref(store("gym1"), "schools/mot/students/stu2/photo.jpg"), bytes, jpeg));
    await assertFails(uploadBytes(ref(store("admin1"), "schools/mot/students/stu2/photo.jpg"), bytes, { contentType: "application/pdf" }));
    await assertFails(uploadBytes(ref(store("admin1"), "schools/mot/students/stu2/notes.txt"), bytes, jpeg));
  });
});
