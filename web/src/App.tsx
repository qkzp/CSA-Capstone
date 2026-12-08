import { Suspense, lazy } from "react";
import { Alert, Button, Center, Loader, Stack } from "@mantine/core";
import { doSignOut, useAuth, type Role } from "./auth/AuthProvider";
import { RequireRole } from "./auth/RequireRole";
import { DataProvider, useData } from "./data/DataProvider";
import { OfflineBanner } from "./components/OfflineBanner";
import { Frame } from "./components/Frame";
import { Home } from "./pages/Home";
import { SignIn } from "./pages/SignIn";
import { GymQueue } from "./pages/GymQueue";
import { GymDisplay } from "./pages/GymDisplay";
import { Lookup } from "./pages/Lookup";
import { Handoff } from "./pages/Handoff";
import { Changes } from "./pages/Changes";

// Split the heavy, role-specific screens into their own downloads: gym staff
// never load the camera library, scanners never load the admin screens.
const Scanner = lazy(() => import("./pages/Scanner"));
const Admin = lazy(() => import("./pages/admin/Admin"));
const TagsPrint = lazy(() => import("./pages/TagsPrint"));

const spinner = <Center mih="60dvh"><Loader aria-label="Loading" /></Center>;

function Gate({ roles, children }: { roles: Role[]; children: React.ReactNode }) {
  return <RequireRole roles={roles}><Suspense fallback={spinner}>{children}</Suspense></RequireRole>;
}

function Screen({ route }: { route: string[] }) {
  const auth = useAuth();
  const { error } = useData();
  if (auth.kind !== "ready") return null;
  const [page, arg] = route;
  const all: Role[] = ["admin", "office", "gym", "scanner"];

  const body = (() => {
    switch (page) {
      case undefined: return <Home staff={auth.staff} />;
      case "scan": return <Gate roles={["scanner", "admin"]}><Scanner /></Gate>;
      case "gym": return <Gate roles={["gym", "admin"]}><GymQueue /></Gate>;
      case "display": return <Gate roles={["gym", "admin"]}><GymDisplay /></Gate>;
      case "lookup": return <Gate roles={all}><Lookup /></Gate>;
      case "handoff": return <Gate roles={["gym", "scanner", "admin"]}><Handoff familyId={arg ?? ""} /></Gate>;
      case "changes": return <Gate roles={["office", "admin"]}><Changes /></Gate>;
      case "admin": return <Gate roles={["admin"]}><Admin tab={arg} /></Gate>;
      case "tags": return <Gate roles={["admin"]}><TagsPrint only={arg} /></Gate>;
      default: return <Frame title="Not found"><Alert color="yellow">That screen doesn't exist. <a href="#/">Go home</a>.</Alert></Frame>;
    }
  })();

  return (
    <>
      {error && <Alert color="red" radius={0} title="Data problem">{error}</Alert>}
      {body}
    </>
  );
}

export default function App({ route }: { route: string[] }) {
  const auth = useAuth();
  let body: React.ReactNode;
  switch (auth.kind) {
    case "loading":
      body = spinner;
      break;
    case "signedOut":
      body = <SignIn />;
      break;
    case "noAccess":
    case "disabled":
      body = (
        <Center mih="100dvh" p="md">
          <Stack maw={420}>
            <Alert color="red" role="alert" title={auth.kind === "disabled" ? "Access turned off" : "No access"}>
              {auth.kind === "disabled"
                ? "Your access has been turned off. Contact the school admin."
                : "This account doesn't have access to MOT Carline. Contact the school admin."}
            </Alert>
            <Button variant="default" onClick={doSignOut}>Sign out</Button>
          </Stack>
        </Center>
      );
      break;
    case "ready":
      // Data listeners start only for active staff (the rules would deny anyone else anyway).
      body = <DataProvider><Screen route={route} /></DataProvider>;
      break;
  }
  return (
    <>
      <OfflineBanner />
      {body}
    </>
  );
}
