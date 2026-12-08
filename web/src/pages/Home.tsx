import { Alert, Badge, Group, Paper, SimpleGrid, Stack, Text, UnstyledButton } from "@mantine/core";
import { IconBuildingCommunity, IconCalendarEvent, IconDeviceTv, IconListNumbers, IconScan, IconSearch } from "@tabler/icons-react";
import type { Staff } from "../auth/AuthProvider";
import { useData } from "../data/DataProvider";
import { Frame, SCREENS } from "../components/Frame";
import { href } from "../lib/router";

const ICONS: Record<string, typeof IconScan> = {
  scan: IconScan, gym: IconListNumbers, display: IconDeviceTv, lookup: IconSearch, changes: IconCalendarEvent, admin: IconBuildingCommunity,
};
const HINTS: Record<string, string> = {
  scan: "Scan car tags at the curb",
  gym: "Send students out to their cars",
  display: "Full-screen view for the gym TV",
  lookup: "See who rides in a car",
  changes: "Record today's changes before 2:00 PM",
  admin: "Today, roster, staff, logs, tags",
};

export function Home({ staff }: { staff: Staff }) {
  const { day, pickups } = useData();
  const notPickedUp = [...pickups.values()].filter((p) => p.status === "not_picked_up").length;
  const screens = SCREENS.filter((s) => s.roles.includes(staff.role));

  return (
    <Frame title={`Hi, ${staff.name.split(" ")[0]}`}>
      <Stack>
        <Group gap="xs"><Text>Signed in as</Text><Badge size="lg">{staff.role}</Badge></Group>
        {staff.role === "admin" && notPickedUp > 0 && (
          <Alert color="red" variant="filled" title={`${notPickedUp} student${notPickedUp === 1 ? "" : "s"} not picked up today`}>
            <a href={href("admin", "today")} style={{ color: "white", fontWeight: 700 }}>Open Admin › Today</a>
          </Alert>
        )}
        {staff.role === "admin" && day === null && (
          <Alert color="yellow" title="Today's plan isn't set up">
            <a href={href("admin", "today")}>Set it up in Admin › Today</a>
          </Alert>
        )}
        <SimpleGrid cols={{ base: 1, xs: 2 }}>
          {screens.map((s) => {
            const Icon = ICONS[s.path];
            return (
              <UnstyledButton key={s.path} component="a" href={href(s.path)}>
                <Paper withBorder p="lg" radius="md" h="100%">
                  <Group wrap="nowrap" align="flex-start">
                    <Icon size={36} aria-hidden />
                    <div>
                      <Text fw={700} fz="lg">{s.label}</Text>
                      <Text c="dimmed" size="sm">{HINTS[s.path]}</Text>
                    </div>
                  </Group>
                </Paper>
              </UnstyledButton>
            );
          })}
        </SimpleGrid>
      </Stack>
    </Frame>
  );
}
