import { FieldValue, type Firestore } from "firebase-admin/firestore";

export const ROLES = ["admin", "office", "gym", "scanner"] as const;
export type Role = (typeof ROLES)[number];

export type Decision =
  | { ok: true; action: "allowed" | "onboarded" }
  | { ok: false; reason: DenyReason };

export type DenyReason =
  | "email-not-verified"
  | "wrong-domain"
  | "no-invite"
  | "bad-invite"
  | "disabled"
  | "not-staff";

export interface SigningInUser {
  uid: string;
  email?: string | null;
  emailVerified?: boolean;
}

export function normalizeEmail(email: string | null | undefined): string {
  return (email ?? "").trim().toLowerCase();
}

/** True only for a verified address ending in exactly "@<domain>". */
export function emailInDomain(user: SigningInUser, domain: string): DenyReason | null {
  if (!user.emailVerified) return "email-not-verified";
  const d = domain.trim().toLowerCase();
  const email = normalizeEmail(user.email);
  if (!d || !email.endsWith(`@${d}`)) return "wrong-domain";
  return null;
}

function invitePath(schoolId: string, email: string) {
  return `schools/${schoolId}/staffInvites/${email}`;
}
function staffPath(schoolId: string, uid: string) {
  return `schools/${schoolId}/staff/${uid}`;
}

/**
 * beforeUserCreated: reject account creation unless the person is in the school
 * domain AND has an invite. Read-only on purpose: account creation can still fail
 * after this hook returns, so nothing is written here.
 */
export async function checkNewAccount(
  db: Firestore,
  schoolId: string,
  domain: string,
  user: SigningInUser,
): Promise<Decision> {
  const domainProblem = emailInDomain(user, domain);
  if (domainProblem) return { ok: false, reason: domainProblem };

  const invite = await db.doc(invitePath(schoolId, normalizeEmail(user.email))).get();
  if (!invite.exists) return { ok: false, reason: "no-invite" };
  return { ok: true, action: "allowed" };
}

/**
 * beforeUserSignedIn: runs on EVERY sign-in, including the first one right after
 * the account is created.
 *  - Existing staff record: allow only if status is "active".
 *  - No staff record yet: consume the invite and create the staff record, in one
 *    transaction so two parallel sign-ins can't both use the same invite.
 */
export async function checkSignIn(
  db: Firestore,
  schoolId: string,
  domain: string,
  user: SigningInUser,
): Promise<Decision> {
  const domainProblem = emailInDomain(user, domain);
  if (domainProblem) return { ok: false, reason: domainProblem };

  const email = normalizeEmail(user.email);
  const staffRef = db.doc(staffPath(schoolId, user.uid));
  const inviteRef = db.doc(invitePath(schoolId, email));

  return db.runTransaction(async (tx): Promise<Decision> => {
    const staff = await tx.get(staffRef);
    if (staff.exists) {
      return staff.get("status") === "active"
        ? { ok: true, action: "allowed" }
        : { ok: false, reason: "disabled" };
    }

    const invite = await tx.get(inviteRef);
    if (!invite.exists) return { ok: false, reason: "not-staff" };

    const role = invite.get("role");
    const name = invite.get("name");
    if (!ROLES.includes(role) || typeof name !== "string" || name.length === 0) {
      return { ok: false, reason: "bad-invite" };
    }

    tx.create(staffRef, {
      name,
      email,
      role,
      status: "active",
      invitedBy: invite.get("invitedBy") ?? "bootstrap",
      createdAt: FieldValue.serverTimestamp(),
    });
    tx.delete(inviteRef); // single use
    return { ok: true, action: "onboarded" };
  });
}
