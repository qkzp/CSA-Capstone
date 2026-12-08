// Onboarding logic tests against the Firestore emulator. Run with: npm run test:functions
import { beforeAll, beforeEach, describe, expect, test } from "vitest";
import type { Firestore } from "firebase-admin/firestore";
import { testDb } from "./helpers.js";
import { checkNewAccount, checkSignIn } from "../src/onboarding.js";

const SCHOOL = "mot";
const DOMAIN = "mot.test";
let db: Firestore;

beforeAll(() => {
  db = testDb();
});

beforeEach(async () => {
  await db.recursiveDelete(db.doc(`schools/${SCHOOL}`));
  await db.doc(`schools/${SCHOOL}/staffInvites/pat.gym@mot.test`).set({ role: "gym", name: "Pat Gym", invitedBy: "admin1" });
});

const pat = { uid: "uid-pat", email: "Pat.Gym@mot.test", emailVerified: true };

describe("beforeUserCreated check", () => {
  test("allows an invited, verified, in-domain account (email case ignored)", async () => {
    expect(await checkNewAccount(db, SCHOOL, DOMAIN, pat)).toEqual({ ok: true, action: "allowed" });
  });

  test("rejects other domains, look-alike domains, unverified emails and uninvited people", async () => {
    expect(await checkNewAccount(db, SCHOOL, DOMAIN, { ...pat, email: "pat.gym@gmail.com" })).toMatchObject({ reason: "wrong-domain" });
    expect(await checkNewAccount(db, SCHOOL, DOMAIN, { ...pat, email: "pat.gym@evilmot.test" })).toMatchObject({ reason: "wrong-domain" });
    expect(await checkNewAccount(db, SCHOOL, DOMAIN, { ...pat, emailVerified: false })).toMatchObject({ reason: "email-not-verified" });
    expect(await checkNewAccount(db, SCHOOL, DOMAIN, { ...pat, email: "kim@mot.test" })).toMatchObject({ reason: "no-invite" });
  });

  test("writes nothing", async () => {
    await checkNewAccount(db, SCHOOL, DOMAIN, pat);
    expect((await db.doc(`schools/${SCHOOL}/staff/uid-pat`).get()).exists).toBe(false);
  });
});

describe("beforeUserSignedIn check", () => {
  test("first sign-in turns the invite into an active staff record and consumes the invite", async () => {
    expect(await checkSignIn(db, SCHOOL, DOMAIN, pat)).toEqual({ ok: true, action: "onboarded" });
    const staff = await db.doc(`schools/${SCHOOL}/staff/uid-pat`).get();
    expect(staff.data()).toMatchObject({ role: "gym", name: "Pat Gym", status: "active", email: "pat.gym@mot.test" });
    expect((await db.doc(`schools/${SCHOOL}/staffInvites/pat.gym@mot.test`).get()).exists).toBe(false);
  });

  test("later sign-ins are allowed while active, denied once disabled", async () => {
    await checkSignIn(db, SCHOOL, DOMAIN, pat);
    expect(await checkSignIn(db, SCHOOL, DOMAIN, pat)).toEqual({ ok: true, action: "allowed" });
    await db.doc(`schools/${SCHOOL}/staff/uid-pat`).update({ status: "disabled" });
    expect(await checkSignIn(db, SCHOOL, DOMAIN, pat)).toMatchObject({ ok: false, reason: "disabled" });
  });

  test("an invite can only be used by one account", async () => {
    expect(await checkSignIn(db, SCHOOL, DOMAIN, pat)).toMatchObject({ ok: true });
    expect(await checkSignIn(db, SCHOOL, DOMAIN, { ...pat, uid: "uid-other" })).toMatchObject({ ok: false, reason: "not-staff" });
  });

  test("two simultaneous first sign-ins create exactly one staff record", async () => {
    const results = await Promise.all([
      checkSignIn(db, SCHOOL, DOMAIN, pat),
      checkSignIn(db, SCHOOL, DOMAIN, { ...pat, uid: "uid-race" }),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect((await db.collection(`schools/${SCHOOL}/staff`).get()).size).toBe(1);
  });

  test("a tampered invite with an unknown role is refused", async () => {
    await db.doc(`schools/${SCHOOL}/staffInvites/pat.gym@mot.test`).update({ role: "superadmin" });
    expect(await checkSignIn(db, SCHOOL, DOMAIN, pat)).toMatchObject({ ok: false, reason: "bad-invite" });
  });
});
