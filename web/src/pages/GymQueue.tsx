import { Button, Group, Paper, Stack, Text, Title } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconArrowBackUp, IconWalk } from "@tabler/icons-react";
import { useData } from "../data/DataProvider";
import { errorMessage, setQueueStatus } from "../data/actions";
import { buildCarCards } from "../lib/carline";
import { href } from "../lib/router";
import { clockTime } from "../lib/time";
import { Frame } from "../components/Frame";
import { ChangedBadge, StatusBadge } from "../components/badges";
import { DayStatusNotice } from "../components/DayStatus";
import type { QueueStatus } from "../types";

/** Gym staff: send called cars' students out, in arrival order. */
export function GymQueue() {
  const { queue, pickups, students, families, date } = useData();
  const active = buildCarCards(queue.filter((e) => e.status !== "picked_up"), pickups, students, families);
  const doneCount = queue.length - active.length;

  const move = (familyId: string, carNumber: number, status: QueueStatus) => {
    setQueueStatus(date, familyId, status).catch((e) =>
      notifications.show({ color: "red", title: `Car ${carNumber} not updated`, message: errorMessage(e) }));
  };

  return (
    <Frame title="Gym queue">
      <Stack>
        <DayStatusNotice />
        {active.length === 0 && <Text c="dimmed" fz="lg">No cars waiting. New cars appear here as they're scanned.</Text>}
        {active.map(({ entry, riders, notInThisCar }) => (
          <Paper key={entry.id} withBorder p="md" radius="md">
            <Stack gap="xs">
              <Group justify="space-between" wrap="nowrap">
                <Title order={2} fz={40} style={{ fontVariantNumeric: "tabular-nums" }}>{entry.carNumber}</Title>
                <Stack gap={2} align="flex-end">
                  <StatusBadge status={entry.status} size="lg" />
                  <Text size="sm" c="dimmed">{entry.pendingSync ? "Syncing…" : clockTime(entry.scannedAt?.toDate())}</Text>
                </Stack>
              </Group>
              {riders.map((r) => (
                <Group key={r.student.id} gap="xs">
                  <Text fz="lg" fw={600}>{r.student.name}</Text>
                  <Text c="dimmed">Gr {r.student.grade} · {r.student.homeroom}</Text>
                  {r.changed && <ChangedBadge size="sm" />}
                </Group>
              ))}
              {riders.length === 0 && <Text c="red" fw={600}>No car riders for this car today. Check with the office.</Text>}
              {notInThisCar.length > 0 && (
                <Text size="sm" c="dimmed">Not in this car today: {notInThisCar.map((r) => r.student.name).join(", ")}</Text>
              )}
              <Group grow>
                {entry.status === "called" ? (
                  <Button size="lg" h={60} leftSection={<IconWalk aria-hidden />} onClick={() => move(entry.familyId, entry.carNumber, "walking")}>
                    Send out
                  </Button>
                ) : (
                  <Button size="lg" h={60} variant="default" leftSection={<IconArrowBackUp aria-hidden />} onClick={() => move(entry.familyId, entry.carNumber, "called")}>
                    Undo send out
                  </Button>
                )}
                <Button size="lg" h={60} variant="light" component="a" href={href("handoff", entry.familyId)}>
                  Check at car
                </Button>
              </Group>
            </Stack>
          </Paper>
        ))}
        {doneCount > 0 && <Text c="dimmed">{doneCount} car{doneCount === 1 ? "" : "s"} picked up today.</Text>}
      </Stack>
    </Frame>
  );
}

export default GymQueue;
