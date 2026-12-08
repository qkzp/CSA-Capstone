import { useEffect, useState } from "react";
import { Alert, Badge, Button, Group, Paper, SimpleGrid, Stack, Switch, Table, Text, Title } from "@mantine/core";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { IconAlertOctagon } from "@tabler/icons-react";
import { Timestamp, doc, getDoc, updateDoc } from "firebase/firestore";
import { db, schoolPath } from "../../firebase";
import { useData } from "../../data/DataProvider";
import { errorMessage, recordLatePickup, runDayJob } from "../../data/actions";
import { clockTime } from "../../lib/time";

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <Paper withBorder p="md" radius="md">
      <Text fz={36} fw={800} style={{ fontVariantNumeric: "tabular-nums" }}>{value}</Text>
      <Text c="dimmed">{label}</Text>
    </Paper>
  );
}

export function AdminToday() {
  const data = useData();
  const [busy, setBusy] = useState<string | null>(null);
  const [keepHistory, setKeepHistory] = useState<boolean | null>(null);

  useEffect(() => {
    getDoc(doc(db, schoolPath())).then((s) => setKeepHistory(s.get("keepHistory") === true)).catch(() => setKeepHistory(false));
  }, []);

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    try {
      await fn();
      notifications.show({ color: "green", message: `${label}: done` });
    } catch (e) {
      notifications.show({ color: "red", title: `${label} failed`, message: errorMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  const dayRef = doc(db, schoolPath("days", data.date));
  const carRiders = [...data.pickups.values()].filter((p) => p.mode === "car");
  const released = carRiders.filter((p) => p.status === "picked_up").length;
  const flagged = carRiders.filter((p) => p.status === "not_picked_up");
  const waiting = carRiders.filter((p) => p.status === "pending").length;

  const confirmClose = () => modals.openConfirmModal({
    title: "Close out dismissal now?",
    children: <Text>Scans and handoffs stop, every car rider still waiting is flagged "not picked up", and today's log is written. This normally runs at 4:00 PM.</Text>,
    labels: { confirm: "Close out now", cancel: "Cancel" },
    confirmProps: { color: "red" },
    onConfirm: () => run("Close-out", () => runDayJob({ action: "close", date: data.date })),
  });

  return (
    <Stack>
      {flagged.length > 0 && (
        <Alert color="red" variant="filled" icon={<IconAlertOctagon size={28} aria-hidden />} title={`${flagged.length} student${flagged.length === 1 ? "" : "s"} not picked up`} styles={{ title: { fontSize: 22 } }}>
          <Stack gap="xs" mt="xs">
            {flagged.map((p) => {
              const s = data.students.get(p.id);
              return (
                <Group key={p.id} justify="space-between">
                  <Text c="white" fw={600}>{s?.name ?? p.id} (Gr {s?.grade}, car {p.plannedFamilyId ? data.families.get(p.plannedFamilyId)?.carNumber : "?"})</Text>
                  <Button size="xs" variant="white" color="red" loading={busy === p.id}
                    onClick={() => run("Late pickup recorded", async () => {
                      setBusy(p.id);
                      await recordLatePickup(data.date, p.id);
                      await runDayJob({ action: "rebuildLog", date: data.date });
                    })}>
                    Record late pickup
                  </Button>
                </Group>
              );
            })}
          </Stack>
        </Alert>
      )}

      <Paper withBorder p="md" radius="md">
        <Group justify="space-between">
          <div>
            <Title order={2} fz="h3">Today, {data.date}</Title>
            {data.day ? (
              <Group gap="xs" mt={4}>
                <Badge size="lg" color={data.day.status === "open" ? "green" : data.day.status === "locked" ? "orange" : "gray"}>{data.day.status}</Badge>
                <Text c="dimmed">Changes cutoff {clockTime(data.day.cutoffAt?.toDate())}</Text>
              </Group>
            ) : data.day === null ? (
              <Text c="red" fw={600}>Not set up. The 6:00 AM job hasn't run for today (weekend, or it failed).</Text>
            ) : <Text c="dimmed">Loading…</Text>}
          </div>
          <Group>
            <Button variant={data.day === null ? "filled" : "default"} loading={busy === "Set up"} onClick={() => run("Set up", () => runDayJob({ action: "setup", date: data.date }))}>
              {data.day === null ? "Set up today's plan" : "Re-run setup (adds new students)"}
            </Button>
            {data.day?.status === "open" && (
              <Button color="orange" loading={busy === "Lock"} onClick={() => run("Lock", () => updateDoc(dayRef, { status: "locked" }))}>Lock changes now</Button>
            )}
            {data.day?.status === "locked" && (
              <Button variant="default" loading={busy === "Reopen"}
                onClick={() => run("Reopen", () => updateDoc(dayRef, { status: "open", cutoffAt: Timestamp.fromMillis(Date.now() + 15 * 60_000) }))}>
                Reopen changes for 15 min
              </Button>
            )}
            {data.day && data.day.status !== "closed" && <Button color="red" variant="light" onClick={confirmClose}>Close out now</Button>}
            {data.day?.status === "closed" && (
              <Button variant="default" loading={busy === "Rebuild log"} onClick={() => run("Rebuild log", () => runDayJob({ action: "rebuildLog", date: data.date }))}>Rebuild log</Button>
            )}
          </Group>
        </Group>
      </Paper>

      <SimpleGrid cols={{ base: 2, sm: 4 }}>
        <Stat label="cars scanned" value={data.queue.length} />
        <Stat label="car riders released" value={`${released}/${carRiders.length}`} />
        <Stat label="car riders waiting" value={waiting} />
        <Stat label="changes today" value={data.changes.length} />
      </SimpleGrid>

      <Paper withBorder p="md" radius="md">
        <Title order={3} fz="h4" mb="xs">Schedule (school days, New York time)</Title>
        <Table>
          <Table.Tbody>
            <Table.Tr><Table.Td>6:00 AM</Table.Td><Table.Td>Create today's plan from each student's usual way home</Table.Td></Table.Tr>
            <Table.Tr><Table.Td>2:00 PM</Table.Td><Table.Td>Lock same-day changes</Table.Td></Table.Tr>
            <Table.Tr><Table.Td>4:00 PM</Table.Td><Table.Td>Close out: flag anyone not picked up, write the log</Table.Td></Table.Tr>
            <Table.Tr><Table.Td>July 1</Table.Td><Table.Td>Delete last school year's daily data (unless kept below)</Table.Td></Table.Tr>
          </Table.Tbody>
        </Table>
      </Paper>

      <Switch
        size="md"
        label="Keep daily history after the school year ends"
        description="Off: daily dismissal data and logs are deleted every July 1 (recommended: stores less student data)."
        checked={keepHistory ?? false}
        disabled={keepHistory === null}
        onChange={(e) => {
          const v = e.currentTarget.checked;
          setKeepHistory(v);
          run("Setting saved", () => updateDoc(doc(db, schoolPath()), { keepHistory: v }));
        }}
      />
    </Stack>
  );
}
