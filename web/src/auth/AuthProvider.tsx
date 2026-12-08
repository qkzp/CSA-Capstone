import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { auth, db, schoolPath } from "../firebase";

export type Role = "admin" | "office" | "gym" | "scanner";

export interface Staff {
  name: string;
  email: string;
  role: Role;
  status: "active" | "disabled";
}

// One explicit state instead of several booleans, so screens can't end up in
// impossible combinations like "signed in but loading but no staff".
export type AuthState =
  | { kind: "loading" }
  | { kind: "signedOut" }
  | { kind: "noAccess"; user: User }        // signed in, no staff record
  | { kind: "disabled"; user: User; staff: Staff }
  | { kind: "ready"; user: User; staff: Staff };

const AuthContext = createContext<AuthState>({ kind: "loading" });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [state, setState] = useState<AuthState>({ kind: "loading" });

  useEffect(() => onAuthStateChanged(auth, setUser), []);

  useEffect(() => {
    if (user === undefined) return setState({ kind: "loading" });
    if (user === null) return setState({ kind: "signedOut" });

    setState({ kind: "loading" });
    // Live listener: if an admin changes this person's role or disables them,
    // the app updates immediately, with no sign-out needed. The security rules
    // enforce the same thing on the server independently.
    return onSnapshot(
      doc(db, schoolPath("staff", user.uid)),
      (snap) => {
        if (!snap.exists()) return setState({ kind: "noAccess", user });
        const staff = snap.data() as Staff;
        setState(staff.status === "active" ? { kind: "ready", user, staff } : { kind: "disabled", user, staff });
      },
      () => setState({ kind: "noAccess", user }),
    );
  }, [user]);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
export const doSignOut = () => signOut(auth);
