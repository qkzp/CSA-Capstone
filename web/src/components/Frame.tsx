import type { ReactNode } from "react";
import { Anchor, Box, Burger, Drawer, Group, Stack, Text } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { doSignOut, useAuth, type Role } from "../auth/AuthProvider";
import { href } from "../lib/router";

export const SCREENS: { path: string; label: string; roles: Role[] }[] = [
  { path: "scan", label: "Scanner", roles: ["scanner", "admin"] },
  { path: "gym", label: "Gym queue", roles: ["gym", "admin"] },
  { path: "display", label: "Gym display (TV)", roles: ["gym", "admin"] },
  { path: "lookup", label: "Number lookup", roles: ["admin", "office", "gym", "scanner"] },
  { path: "changes", label: "Same-day changes", roles: ["office", "admin"] },
  { path: "admin", label: "Admin", roles: ["admin"] },
];

/** Page frame: title bar with a menu of the screens this role can use. */
export function Frame({ title, children, wide }: { title: string; children: ReactNode; wide?: boolean }) {
  const auth = useAuth();
  const [open, { toggle, close }] = useDisclosure(false);
  const role = auth.kind === "ready" ? auth.staff.role : null;
  const links = SCREENS.filter((s) => role && s.roles.includes(role));

  return (
    <Box>
      <a href="#main" className="skip-link" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>
        Skip to main content
      </a>
      <Group component="header" justify="space-between" px="md" py="sm" style={{ borderBottom: "1px solid var(--mantine-color-default-border)" }}>
        <Group gap="sm">
          <Burger opened={open} onClick={toggle} aria-label="Open menu" size="lg" />
          <Text component="h1" fw={700} fz="xl" m={0}>{title}</Text>
        </Group>
        <Anchor href="#/" fw={600}>MOT Carline</Anchor>
      </Group>
      <Drawer opened={open} onClose={close} title="Menu" size="xs">
        <Stack component="nav" aria-label="Screens">
          <Anchor href="#/" onClick={close} fz="lg">Home</Anchor>
          {links.map((l) => (
            <Anchor key={l.path} href={href(l.path)} onClick={close} fz="lg">{l.label}</Anchor>
          ))}
          <Anchor component="button" onClick={doSignOut} fz="lg" ta="left">Sign out</Anchor>
        </Stack>
      </Drawer>
      <Box component="main" id="main" tabIndex={-1} p="md" maw={wide ? 1200 : 560} mx="auto">
        {children}
      </Box>
    </Box>
  );
}
