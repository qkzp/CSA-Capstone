// Every write the app makes. Each matches a security rule exactly (field names,
// server timestamps, "by" = the signed-in user), and each is safe to repeat.
import { FirebaseError } from "firebase/app";
import { addDoc, collection, doc, getDoc, runTransaction, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { auth, db, functions, schoolPath } from "../firebase";
import type { Mode, Pickup, QueueEntry, QueueStatus } from "../types";

const uid = () => {
  const u = auth.currentUser?.uid;
  if (!u) throw new Error("Not signed in");
  return u;
};

export const isPermissionDenied = (e: unknown) => e instanceof FirebaseError && e.code === "permission-denied";

// ---------------------------------------------------------------- scanning

export type QueueResult =
  | { kind: "queued"; write: Promise<void> }
  | { kind: "already"; entry: QueueEntry };

/**
 * Put a car in today's queue. The doc ID is the familyId, so:
 *  - a double scan on this phone is caught locally ("already") with no write;
 *  - a simultaneous scan on another phone is rejected by the server, and the
 *    returned `write` promise rejects (the caller re-checks and shows "already").
 * The write is NOT awaited for the UI: offline, it's queued in the local cache and
 * the car still appears on screens on this device immediately.
 */
export function queueCar(date: string, familyId: string, carNumber: number, source: "qr" | "manual", existing: QueueEntry | undefined): QueueResult {
  if (existing) return { kind: "already", entry: existing };
  const write = setDoc(doc(db, schoolPath("days", date, "queue", familyId)), {
    familyId, carNumber, scannedAt: serverTimestamp(), scannedBy: uid(), status: "called", source,
  });
  return { kind: "queued", write };
}

/** After a rejected write: was it because another phone queued the car first? */
export async function queuedElsewhere(date: string, familyId: string): Promise<boolean> {
  try {
    return (await getDoc(doc(db, schoolPath("days", date, "queue", familyId)))).exists();
  } catch {
    return false;
  }
}

export function setQueueStatus(date: string, familyId: string, status: QueueStatus): Promise<void> {
  return updateDoc(doc(db, schoolPath("days", date, "queue", familyId)), {
    status, statusUpdatedBy: uid(), statusUpdatedAt: serverTimestamp(),
  });
}

// ---------------------------------------------------------------- handoff

export class AlreadyReleased extends Error {
  constructor(public by: string | undefined, public at: Date | undefined) { super("Already released"); }
}

/**
 * Confirm one child is in the car.
 * Online: a transaction re-reads the pickup on the server, so if another staff
 * member confirmed a second ago we show "already released by X" instead of
 * silently succeeding. When this was the last rider, the car is marked picked_up
 * in the same transaction.
 * Offline: transactions need the server, so we fall back to a plain queued write.
 * That is still safe: the rules only allow pending -> picked_up once, so a
 * conflicting duplicate is rejected when it syncs.
 */
export async function confirmHandoff(opts: {
  date: string; studentId: string; familyId: string; otherRiderIds: string[]; online: boolean; localOthersDone: boolean;
}): Promise<"confirmed" | "queued-offline"> {
  const base = schoolPath("days", opts.date);
  const pickupRef = doc(db, base, "pickups", opts.studentId);
  const queueRef = doc(db, base, "queue", opts.familyId);
  const confirm = { status: "picked_up", confirmedBy: uid(), confirmedAt: serverTimestamp() };
  const carDone = { status: "picked_up", statusUpdatedBy: uid(), statusUpdatedAt: serverTimestamp() };

  if (!opts.online) {
    void updateDoc(pickupRef, confirm).catch((e) => console.error("offline confirm rejected", e));
    if (opts.localOthersDone) void updateDoc(queueRef, carDone).catch(() => undefined);
    return "queued-offline";
  }

  await runTransaction(db, async (tx) => {
    const p = await tx.get(pickupRef);
    const pd = p.data() as Pickup | undefined;
    if (pd?.status === "picked_up") throw new AlreadyReleased(pd.confirmedBy, pd.confirmedAt?.toDate());
    const others = await Promise.all(opts.otherRiderIds.map((id) => tx.get(doc(db, base, "pickups", id))));
    const q = await tx.get(queueRef);
    tx.update(pickupRef, confirm);
    const othersDone = others.every((o) => o.get("status") === "picked_up");
    if (othersDone && q.exists() && q.get("status") !== "picked_up") tx.update(queueRef, carDone);
  });
  return "confirmed";
}

/** Admin only, after the 4 PM close-out. */
export function recordLatePickup(date: string, studentId: string): Promise<void> {
  return updateDoc(doc(db, schoolPath("days", date, "pickups", studentId)), {
    status: "picked_up", late: true, confirmedBy: uid(), confirmedAt: serverTimestamp(),
  });
}

// ---------------------------------------------------------------- same-day changes

export function submitChange(date: string, c: { studentId: string; newMode: Mode; newFamilyId?: string; note?: string }) {
  const data: Record<string, unknown> = {
    studentId: c.studentId, newMode: c.newMode, requestedBy: uid(), createdAt: serverTimestamp(),
  };
  if (c.newMode === "car") data.newFamilyId = c.newFamilyId;
  if (c.note?.trim()) data.note = c.note.trim().slice(0, 200);
  return addDoc(collection(db, schoolPath("days", date, "changes")), data);
}

// ---------------------------------------------------------------- admin callables

export const runDayJob = httpsCallable<{ action: "setup" | "lock" | "close" | "rebuildLog"; date?: string }, Record<string, unknown>>(functions, "runDayJob");

export interface ImportResponse {
  committed: boolean;
  summary: { familiesNew: number; familiesUpdated: number; studentsNew: number; studentsUpdated: number; familiesToRemove: number; studentsToRemove: number; tagsToPrint: number };
  errors: { row: number; column: string; message: string }[];
  errorCount: number;
  ignoredColumns: string[];
  newTags: { familyId: string; carNumber: number }[];
  removed: { families: string[]; students: string[] };
}
export const importRoster = httpsCallable<{ csv: string; commit?: boolean; removeMissing?: boolean }, ImportResponse>(functions, "importRoster", { timeout: 300_000 });

/** Plain-language message for any error, for notifications. */
export function errorMessage(e: unknown): string {
  if (e instanceof AlreadyReleased) return "Already released.";
  if (isPermissionDenied(e)) return "Not allowed. The day may be locked or closed, or your role can't do this.";
  if (e instanceof FirebaseError && e.code === "unavailable") return "No connection to the server. Try again.";
  if (e instanceof FirebaseError && e.code.startsWith("functions/")) return e.message;
  return "Something went wrong. Try again.";
}
