import { useMemo, useState } from "react";
import { Alert, Badge, Button, Group, Paper, SegmentedControl, Select, Stack, Table, Text, Textarea, Title } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconClock, IconLock } from "@tabler/icons-react";
import { useAuth } from "../auth/AuthProvider";
import { useData } from "../data/DataProvider";
import { errorMessage, submitChange } from "../data/actions";
import { clockTime, useNow } from "../lib/time";
import { Frame } from "../components/Frame";
import { DayStatusNotice } from "../components/DayStatus";
import { MODE_LABEL, type Mode } from "../types";

function minutesLeft(until: Date, now: Date): string {
  const m = Math.max(0, Math.ceil((until.getTime() - now.getTime()) / 60_000));
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
}

/** Office: record same-day dismissal changes until the 2:00 PM cutoff. */
export function Changes() {
  const data = useData();
  const auth = useAuth();
  const now = useNow(15_000);
  const me = auth.kind === "ready" ? auth.user.uid : "";

  const [studentId, setStudentId] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("car");
  const [familyId, setFamilyId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const cutoffAt = data.day?.cutoffAt?.toDate();
  const locked = !data.day || data.day.status !== "open" || !cutoffAt || now >= cutoffAt;

  const studentOptions = useMemo(() => {
    return [...data.students.values()]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((s) => ({ value: s.id, label: `${s.name} (Gr ${s.grade}, car ${data.families.get(s.familyId)?.carNumber ?? "?"})` }));
  }, [data.students, data.families]);
  const familyOptions = useMemo(() => {
    return [...data.families.values()]
      .sort((a, b) => a.carNumber - b.carNumber)
      .map((f) => ({ value: f.id, label: `Car ${f.carNumber}${f.guardians.length ? ` (${f.guardians.join(", ")})` : ""}` }));
  }, [data.families]);

  const student = studentId ? data.students.get(studentId) : undefined;
  const current = studentId ? data.pickups.get(studentId) : undefined;
  const describePlan = (m: Mode, fid: string | null | undefined) =>
    m === "car" ? `Car ${fid ? data.families.get(fid)?.carNumber ?? "?" : "?"}` : MODE_LABEL[m];

  async function save() {
    if (!student) return;
    if (mode === "car" && !familyId) return;
    setSaving(true);
    try {
      await submitChange(data.date, { studentId: student.id, newMode: mode, newFamilyId: familyId ?? undefined, note });
      notifications.show({ color: "green", message: `Change saved for ${student.name}: ${describePlan(mode, familyId)}` });
      setStudentId(null); setNote(""); setFamilyId(null); setMode("car");
    } catch (e) {
      notifications.show({ color: "red", title: "Change not saved", message: errorMessage(e) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Frame title="Same-day changes" wide>
      <Stack maw={640}>
        <DayStatusNotice />
        {data.day && (locked ? (
          <Alert color="red" variant="filled" icon={<IconLock size={28} aria-hidden />} title={`Changes locked at ${clockTime(cutoffAt)}`} styles={{ title: { fontSize: 22 } }}>
            For an emergency after the cutoff, call the gym directly.
          </Alert>
        ) : (
          <Alert color="blue" icon={<IconClock aria-hidden />} title={`Changes close at ${clockTime(cutoffAt)}`}>
            {minutesLeft(cutoffAt!, now)} left.
          </Alert>
        ))}

        <Paper withBorder p="md" radius="md">
          <fieldset disabled={locked} style={{ border: 0, padding: 0, margin: 0 }} aria-label="New change">
            <Stack>
              <Select
                label="Student" placeholder="Type a name" searchable clearable data={studentOptions}
                value={studentId} onChange={setStudentId} disabled={locked} nothingFoundMessage="No student with that name"
              />
              {student && current && (
                <Text size="sm">Today's plan now: <b>{describePlan(current.mode, current.plannedFamilyId)}</b>{current.changedAt ? " (already changed today)" : ""}</Text>
              )}
              {current?.status === "picked_up" && <Alert color="yellow">This student has already been picked up.</Alert>}
              <div>
                <Text size="sm" fw={500} mb={4} id="mode-label">Going home by</Text>
                <SegmentedControl
                  fullWidth aria-labelledby="mode-label" value={mode} onChange={(v) => setMode(v as Mode)} disabled={locked}
                  data={(["car", "bus", "walker", "aftercare"] as Mode[]).map((m) => ({ value: m, label: m === "car" ? "Car" : MODE_LABEL[m] }))}
                />
              </div>
              {mode === "car" && (
                <Select
                  label="In which car?" description="For example, grandma's car number" placeholder="Car number or name"
                  searchable data={familyOptions} value={familyId} onChange={setFamilyId} disabled={locked}
                />
              )}
              <Textarea
                label="Note for the gym (optional)" description="Keep it short. Don't include medical or custody details."
                maxLength={200} value={note} onChange={(e) => setNote(e.currentTarget.value)} disabled={locked}
                placeholder="Going with grandma"
              />
              <Button size="lg" onClick={save} loading={saving}
                disabled={locked || !student || (mode === "car" && !familyId) || current?.status === "picked_up"}>
                Save change
              </Button>
            </Stack>
          </fieldset>
        </Paper>

        <Title order={2} fz="h3">Today's changes ({data.changes.length})</Title>
        {data.changes.length === 0 ? <Text c="dimmed">No changes yet today.</Text> : (
          <Table striped>
            <Table.Thead>
              <Table.Tr><Table.Th>Time</Table.Th><Table.Th>Student</Table.Th><Table.Th>Now going</Table.Th><Table.Th>Note</Table.Th><Table.Th>By</Table.Th></Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {data.changes.map((c) => (
                <Table.Tr key={c.id}>
                  <Table.Td>{clockTime(c.createdAt?.toDate())}</Table.Td>
                  <Table.Td>{data.students.get(c.studentId)?.name ?? "(removed)"}</Table.Td>
                  <Table.Td><Badge variant="light">{describePlan(c.newMode, c.newFamilyId)}</Badge></Table.Td>
                  <Table.Td>{c.note ?? ""}</Table.Td>
                  <Table.Td>{c.requestedBy === me ? "You" : "Office"}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
        <Group><Text size="sm" c="dimmed">Each change appears in the gym with a "Changed today" badge within a few seconds.</Text></Group>
      </Stack>
    </Frame>
  );
}

export default Changes;
