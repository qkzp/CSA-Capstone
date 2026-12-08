import { useState } from "react";
import { Alert, Button, Center, Paper, Stack, Text, Title } from "@mantine/core";
import { IconBrandGoogle } from "@tabler/icons-react";
import { signInWithPopup } from "firebase/auth";
import { FirebaseError } from "firebase/app";
import { auth, googleProvider } from "../firebase";

// The onboarding function rejects sign-ins with a generic message; Firebase wraps
// it inside an auth/internal-error. Turn that into plain language.
function describe(err: unknown): string | null {
  if (!(err instanceof FirebaseError)) return "Sign-in failed. Please try again.";
  if (err.code === "auth/popup-closed-by-user" || err.code === "auth/cancelled-popup-request") return null;
  if (err.code === "auth/popup-blocked") return "Your browser blocked the sign-in window. Allow pop-ups for this site and try again.";
  if (err.code === "auth/network-request-failed") return "No connection. Check Wi-Fi and try again.";
  if (err.message.includes("PERMISSION_DENIED")) return "This account isn't set up for MOT Carline. Use your school Google account, or ask the school admin for an invite.";
  if (err.message.includes("UNAVAILABLE")) return "Sign-in is temporarily unavailable. Try again in a minute.";
  return "Sign-in failed. Please try again.";
}

export function SignIn() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function go() {
    setError(null);
    setBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Center mih="100dvh" p="md">
      <Paper withBorder shadow="sm" p="xl" radius="md" w="100%" maw={420}>
        <Stack>
          <Title order={1} size="h2">MOT Carline</Title>
          <Text c="dimmed">Staff sign-in</Text>
          {error && (
            <Alert color="red" role="alert" title="Couldn't sign in">
              {error}
            </Alert>
          )}
          <Button size="xl" leftSection={<IconBrandGoogle aria-hidden />} onClick={go} loading={busy}>
            Sign in with school Google
          </Button>
        </Stack>
      </Paper>
    </Center>
  );
}
