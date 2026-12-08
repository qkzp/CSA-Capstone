import type { Firestore } from "firebase-admin/firestore";
import { HttpsError, type CallableRequest } from "firebase-functions/v2/https";

/** Callables check the same staff record the security rules use. */
export async function requireAdmin(db: Firestore, schoolId: string, req: CallableRequest<unknown>): Promise<string> {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in first.");
  const staff = await db.doc(`schools/${schoolId}/staff/${uid}`).get();
  if (!staff.exists || staff.get("status") !== "active" || staff.get("role") !== "admin") {
    throw new HttpsError("permission-denied", "Only admins can do this.");
  }
  return uid;
}
