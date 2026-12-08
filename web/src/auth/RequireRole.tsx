import type { ReactNode } from "react";
import { Alert } from "@mantine/core";
import { useAuth, type Role } from "./AuthProvider";

/**
 * Hides a screen from roles that shouldn't see it. This is only for a tidy UI:
 * the real enforcement is the Firestore security rules on the server.
 */
export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const auth = useAuth();
  if (auth.kind !== "ready") return null;
  if (!roles.includes(auth.staff.role)) {
    return (
      <Alert color="yellow" title="Not available for your role">
        This screen is for: {roles.join(", ")}. You are signed in as {auth.staff.role}.
      </Alert>
    );
  }
  return <>{children}</>;
}
