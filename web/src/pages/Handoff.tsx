import { useState } from "react";
import { Alert, Button, Group, Paper, Stack, Text, Title } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useNetwork } from "@mantine/hooks";
import { IconCircleCheck } from "@tabler/icons-react";
import { useAuth } from "../auth/AuthProvider";
import { useData } from "../data/DataProvider";
import { AlreadyReleased, confirmHandoff, errorMessage } from "../data/actions";
import { allReleased, ridersForFamily, type Rider } from "../lib/carline";
import { signal } from "../lib/feedback";
import { go } from "../lib/router";
import { clockTime } from "../lib/time";
import { Frame } from "../components/Frame";
import { ChangedBadge } from "../components/badges";
import { StudentPhoto } from "../components/StudentPhoto";
import { DayStatusNotice } from "../components/DayStatus";

/**
 * Second check at the car: large photo + name for each child, one Confirm button
 * each. Staff look at the child, then at the photo, then confirm.
 */
export function Handoff({ familyId }: { familyId: string }) {
  const data = useData();
  const auth = useAuth();
  const { online } = useNetwork();
  const [busy, setBusy] = useState<string | null>(null);
  const me = auth.kind === "ready" ? auth.user.uid : "";

  const family = data.families.get(familyId);
  if (!family) {
    return <Frame title="Handoff"><Alert color="red" title="Unknown family">Go back and scan the car again.</Alert></Frame>;
  }
  const entry = data.queueByFamily.get(familyId);
  const { riders, notInThisCar } = ridersForFamily(familyId, data.pickups, data.students, data.families);
  const done = allReleased(riders);

  async function confirm(r: Rider) {
    setBusy(r.student.id);
    try {
      const res = await confirmHandoff({
        date: data.date,
        studentId: r.student.id,
        familyId,
        otherRiderIds: riders.filter((x) => x.student.id !== r.student.id).map((x) => x.student.id),
        online,
        localOthersDone: riders.every((x) => x.student.id === r.student.id || x.pickup.status === "picked_up"),
      });
      signal("success");
      notifications.show({ color: "green", message: res === "confirmed" ? `${r.student.name} released` : `${r.student.name} released (will sync)` });
    } catch (e) {
      signal(e instanceof AlreadyReleased ? "already" : "error");
      notifications.show({
        color: e instanceof AlreadyReleased ? "yellow" : "red",
        title: e instanceof AlreadyReleased ? `${r.student.name} was already released` : `${r.student.name} NOT released`,
        message: e instanceof AlreadyReleased ? `Confirmed at ${clockTime(e.at)}${e.by === me ? " by you" : ""}.` : errorMessage(e),
      });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Frame title={`Car ${family.carNumber}`}>
      <Stack>
        <DayStatusNotice />
        {!entry && (
          <Alert color="red" title="This car hasn't been scanned">
            Scan the tag (or type car {family.carNumber}) first. Children can only be released to a car in today's queue.
          </Alert>
        )}
        {!online && <Alert color="orange" title="No signal">Confirmations are saved on this phone and sync when you're back online.</Alert>}

        {riders.map((r) => {
          const released = r.pickup.status === "picked_up";
          return (
            <Paper key={r.student.id} withBorder p="md" radius="md" bg={released ? "var(--mantine-color-green-light)" : undefined}>
              <Stack align="center" gap="sm">
                <StudentPhoto student={r.student} size={200} />
                <Title order={2} fz={34} ta="center">{r.student.name}</Title>
                <Text fz="lg" c="dimmed">Grade {r.student.grade}, room {r.student.homeroom}</Text>
                {r.changed && (
                  <Stack gap={4} align="center">
                    <ChangedBadge size="lg" />
                    {r.pickup.changeNote && <Text fw={600}>{r.pickup.changeNote}</Text>}
                  </Stack>
                )}
                {released ? (
                  <Group gap="xs" c="green.8">
                    <IconCircleCheck size={36} aria-hidden />
                    <Text fz="xl" fw={700}>
                      Released {clockTime(r.pickup.confirmedAt?.toDate())}{r.pickup.confirmedBy === me ? " by you" : ""}
                      {r.pickup.pendingSync ? " (syncing)" : ""}
                    </Text>
                  </Group>
                ) : (
                  <Button
                    fullWidth size="xl" h={76} fz={24} color="green"
                    disabled={!entry || data.day?.status === "closed"}
                    loading={busy === r.student.id}
                    onClick={() => confirm(r)}
                  >
                    Confirm {r.student.name.split(" ")[0]} is in the car
                  </Button>
                )}
              </Stack>
            </Paper>
          );
        })}

        {riders.length === 0 && data.day && (
          <Alert color="red" title="No car riders for this car today">Don't release anyone. Check with the office.</Alert>
        )}
        {notInThisCar.length > 0 && (
          <Alert color="grape" title="Not going in this car today">
            {notInThisCar.map((r) => r.student.name).join(", ")}. Don't release them to this car.
          </Alert>
        )}

        {done && (
          <Alert color="green" variant="filled" title="All children released" styles={{ title: { fontSize: 24 } }}>
            Car {family.carNumber} can go.
          </Alert>
        )}
        <Button variant="default" size="lg" onClick={() => go("scan")}>Back to scanner</Button>
      </Stack>
    </Frame>
  );
}

export default Handoff;
