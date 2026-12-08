import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { setGlobalOptions } from "firebase-functions/v2";
import { defineString } from "firebase-functions/params";
import { logger } from "firebase-functions";
import { beforeUserCreated, beforeUserSignedIn, HttpsError } from "firebase-functions/v2/identity";
import { onCall, HttpsError as CallError } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { checkNewAccount, checkSignIn, type Decision } from "./onboarding.js";
import { buildDayLog, closeOutDay, lockDay, purgeBefore, setupDay } from "./day.js";
import { applyChange } from "./changes.js";
import { applyImport, parseRoster, planImport, type ExistingFamily, type ExistingStudent } from "./roster.js";
import { requireAdmin } from "./adminAuth.js";
import { SCHOOL_TZ } from "./config.js";
import { DATE_RE, schoolDate } from "./time.js";

initializeApp();

// us-east1 is close to a school in America/New_York. Create the Firestore
// database in us-east1 too: Firestore triggers must run in the database's region.
setGlobalOptions({ region: "us-east1", maxInstances: 10 });

// Set per project in functions/.env.<projectId> (see functions/.env.demo-mot-carline).
const SCHOOL_ID = defineString("SCHOOL_ID", { default: "mot" });
const ALLOWED_EMAIL_DOMAIN = defineString("ALLOWED_EMAIL_DOMAIN");

const db = () => getFirestore();
const today = () => schoolDate(SCHOOL_TZ);

// ===================== Step 1: staff sign-in =====================

const DENIED_MESSAGE = "This account isn't set up for MOT Carline. Ask the school admin for an invite.";

function enforce(hook: string, uid: string, decision: Decision): void {
  if (decision.ok) {
    logger.info("auth.allowed", { hook, uid, action: decision.action });
    return;
  }
  logger.warn("auth.denied", { hook, uid, reason: decision.reason });
  throw new HttpsError("permission-denied", DENIED_MESSAGE);
}

export const onboardBeforeCreate = beforeUserCreated(async (event) => {
  const user = event.data;
  if (!user) throw new HttpsError("invalid-argument", "Missing user.");
  try {
    enforce("beforeCreate", user.uid, await checkNewAccount(db(), SCHOOL_ID.value(), ALLOWED_EMAIL_DOMAIN.value(), user));
  } catch (err) {
    if (err instanceof HttpsError) throw err;
    logger.error("auth.check_failed", { hook: "beforeCreate", uid: user.uid, err: String(err) });
    throw new HttpsError("unavailable", "Sign-in is temporarily unavailable. Try again.");
  }
});

export const onboardBeforeSignIn = beforeUserSignedIn(async (event) => {
  const user = event.data;
  if (!user) throw new HttpsError("invalid-argument", "Missing user.");
  try {
    enforce("beforeSignIn", user.uid, await checkSignIn(db(), SCHOOL_ID.value(), ALLOWED_EMAIL_DOMAIN.value(), user));
  } catch (err) {
    if (err instanceof HttpsError) throw err;
    logger.error("auth.check_failed", { hook: "beforeSignIn", uid: user.uid, err: String(err) });
    throw new HttpsError("unavailable", "Sign-in is temporarily unavailable. Try again.");
  }
});

// ===================== Step 4: same-day changes =====================

export const onChangeCreated = onDocumentCreated(
  { document: "schools/{schoolId}/days/{date}/changes/{changeId}", retry: true },
  async (event) => {
    const { schoolId, date, changeId } = event.params;
    const result = await applyChange(db(), schoolId, date, changeId);
    const log = result === "applied" || result === "duplicate" ? logger.info : logger.warn;
    log("change.apply", { schoolId, date, changeId, result });
  },
);

// ===================== Step 6: scheduled day lifecycle =====================
// Each job is idempotent, so retries are safe and turned on.

const weekdays = (time: string) => `${time.split(":")[1]} ${time.split(":")[0]} * * 1-5`;

export const morningSetup = onSchedule(
  { schedule: weekdays("06:00"), timeZone: SCHOOL_TZ, retryCount: 3 },
  async () => {
    const date = today();
    const res = await setupDay(db(), SCHOOL_ID.value(), date);
    logger.info("job.setup", { date, ...res });
  },
);

export const lockChanges = onSchedule(
  { schedule: weekdays("14:00"), timeZone: SCHOOL_TZ, retryCount: 3 },
  async () => {
    const date = today();
    const res = await lockDay(db(), SCHOOL_ID.value(), date);
    (res === "missing" ? logger.warn : logger.info)("job.lock", { date, result: res });
  },
);

export const closeOut = onSchedule(
  { schedule: weekdays("16:00"), timeZone: SCHOOL_TZ, retryCount: 3 },
  async () => {
    const date = today();
    const res = await closeOutDay(db(), SCHOOL_ID.value(), date);
    // A non-empty list is a child-safety alert; WARN so it stands out in Cloud Logging.
    (res.notPickedUp.length ? logger.warn : logger.info)("job.close", { date, closed: res.closed, notPickedUpCount: res.notPickedUp.length });
  },
);

/** July 1, 3 AM: remove last school year's daily data unless the school keeps history. */
export const purgeOldData = onSchedule(
  { schedule: "0 3 1 7 *", timeZone: SCHOOL_TZ, retryCount: 1, timeoutSeconds: 540 },
  async () => {
    const res = await purgeBefore(db(), SCHOOL_ID.value(), today());
    logger.info("job.purge", { result: res });
  },
);

// ===================== Admin callables =====================

/** Manual override for the scheduled jobs (e.g. setup missed, or close early). */
export const runDayJob = onCall<{ action: string; date?: string }>(async (req) => {
  const schoolId = SCHOOL_ID.value();
  const uid = await requireAdmin(db(), schoolId, req);
  const date = req.data?.date ?? today();
  if (!DATE_RE.test(date)) throw new CallError("invalid-argument", "Date must be YYYY-MM-DD.");
  const action = req.data?.action;
  logger.info("admin.day_job", { uid, action, date });
  switch (action) {
    case "setup": return setupDay(db(), schoolId, date);
    case "lock": return { result: await lockDay(db(), schoolId, date) };
    case "close": return closeOutDay(db(), schoolId, date);
    case "rebuildLog": await buildDayLog(db(), schoolId, date); return { ok: true };
    default: throw new CallError("invalid-argument", "Unknown action.");
  }
});

/**
 * Roster CSV import. Always validates the whole file first; with commit=false it
 * only reports. With commit=true it writes only if there are zero errors.
 */
export const importRoster = onCall<{ csv: string; commit?: boolean; removeMissing?: boolean }>(
  { timeoutSeconds: 300, memory: "512MiB" },
  async (req) => {
    const schoolId = SCHOOL_ID.value();
    const uid = await requireAdmin(db(), schoolId, req);
    const csv = req.data?.csv;
    if (typeof csv !== "string" || csv.length === 0) throw new CallError("invalid-argument", "No CSV received.");
    if (csv.length > 2_000_000) throw new CallError("invalid-argument", "File is too large (max 2 MB).");

    const [fams, studs] = await Promise.all([
      db().collection(`schools/${schoolId}/families`).get(),
      db().collection(`schools/${schoolId}/students`).get(),
    ]);
    const existingFamilies: ExistingFamily[] = fams.docs.map((d) => ({ id: d.id, carNumber: d.get("carNumber"), tagCode: d.get("tagCode") }));
    const existingStudents: ExistingStudent[] = studs.docs.map((d) => ({ id: d.id, familyId: d.get("familyId"), photoPath: d.get("photoPath") }));

    const plan = planImport(parseRoster(csv), existingFamilies, existingStudents, {
      removeMissing: req.data?.removeMissing === true,
      tagPrefix: schoolId.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 6) || "TAG",
    });
    const committed = req.data?.commit === true && plan.errors.length === 0;
    if (committed) await applyImport(db(), schoolId, plan);
    logger.info("admin.import", { uid, committed, errors: plan.errors.length, ...plan.summary });

    return {
      committed,
      summary: plan.summary,
      errors: plan.errors.slice(0, 200),
      errorCount: plan.errors.length,
      ignoredColumns: plan.ignoredColumns,
      newTags: plan.families.filter((f) => f.newTag && !f.isNew).map((f) => ({ familyId: f.id, carNumber: f.carNumber })),
      removed: { families: plan.removeFamilies.map((f) => f.id), students: plan.removeStudents.map((s) => s.id) },
    };
  },
);

