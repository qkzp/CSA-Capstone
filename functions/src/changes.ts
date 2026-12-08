// Applies a same-day change (days/{date}/changes/{id}) to that student's pickup.
// Firestore triggers are delivered at-least-once and not necessarily in order, so:
//  - a redelivered change is a no-op (lastChangeId check),
//  - an older change arriving after a newer one is ignored (createdAt check),
//  - a child who has already been released is never changed.
import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { paths } from "./config.js";

export type ApplyResult = "applied" | "duplicate" | "stale" | "already-released" | "missing-change";

export async function applyChange(db: Firestore, schoolId: string, date: string, changeId: string): Promise<ApplyResult> {
  const changeRef = db.doc(`${paths.changes(schoolId, date)}/${changeId}`);
  return db.runTransaction(async (tx) => {
    const change = await tx.get(changeRef);
    if (!change.exists) return "missing-change";
    const c = change.data()!;
    const pickupRef = db.doc(`${paths.pickups(schoolId, date)}/${c.studentId}`);
    const pickup = await tx.get(pickupRef);
    const p = pickup.data();

    if (p?.lastChangeId === changeId) return "duplicate";
    if (p && p.status !== "pending") return "already-released";
    const createdAt = c.createdAt as Timestamp;
    if (p?.changedAt instanceof Timestamp && p.changedAt.toMillis() > createdAt.toMillis()) return "stale";

    tx.set(
      pickupRef,
      {
        mode: c.newMode,
        plannedFamilyId: c.newMode === "car" ? c.newFamilyId : null,
        status: p?.status ?? "pending",
        changedAt: createdAt,
        lastChangeId: changeId,
        changeNote: typeof c.note === "string" && c.note ? c.note : null,
      },
      { merge: true },
    );
    return "applied";
  });
}
