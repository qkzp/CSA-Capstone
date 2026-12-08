import { useEffect, useState } from "react";
import { Alert, Badge, Button, Group, SimpleGrid, Stack, Table, Text, TextInput, Title } from "@mantine/core";
import { IconDownload } from "@tabler/icons-react";
import { doc, getDoc } from "firebase/firestore";
import { db, schoolPath } from "../../firebase";
import { useData } from "../../data/DataProvider";
import { clockTime } from "../../lib/time";
import { MODE_LABEL, type Mode } from "../../types";

interface Who { uid: string; name: string }
interface Log {
  date: string;
  dayStatus: string;
  counts: { students: number; carRiders: number; pickedUp: number; notPickedUp: number; cars: number; changes: number };
  pickups: { studentId: string; mode: Mode; plannedFamilyId: string | null; status: string; confirmedAt: string | null; confirmedBy: Who | null; changed: boolean; late: boolean }[];
  queue: { familyId: string; carNumber: number; scannedAt: string | null; scannedBy: Who | null; source: string; status: string }[];
  changes: { studentId: string; newMode: Mode; newFamilyId: string | null; note: string | null; requestedBy: Who | null; createdAt: string | null }[];
}

const t = (iso: string | null) => (iso ? clockTime(new Date(iso)) : "");
const csvCell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;

export function AdminLogs() {
  const { students, families, date: today } = useData();
  const [date, setDate] = useState(today);
  const [log, setLog] = useState<Log | null | undefined>(undefined);

  useEffect(() => {
    setLog(undefined);
    getDoc(doc(db, schoolPath("logs", date))).then((s) => setLog(s.exists() ? (s.data() as Log) : null)).catch(() => setLog(null));
  }, [date]);

  const name = (id: string) => students.get(id)?.name ?? `(removed: ${id})`;
  const car = (fid: string | null) => (fid ? families.get(fid)?.carNumber ?? "?" : "");
  const riders = (log?.pickups ?? []).filter((p) => p.mode === "car").sort((a, b) => (a.confirmedAt ?? "z").localeCompare(b.confirmedAt ?? "z"));

  const exportCsv = () => {
    if (!log) return;
    const rows = [["date", "student", "mode", "car", "status", "confirmed_at", "confirmed_by", "changed_today", "late"]];
    for (const p of log.pickups) rows.push([log.date, name(p.studentId), p.mode, String(car(p.plannedFamilyId)), p.status, p.confirmedAt ?? "", p.confirmedBy?.name ?? "", String(p.changed), String(p.late)]);
    const url = URL.createObjectURL(new Blob([rows.map((r) => r.map(csvCell).join(",")).join("\n")], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: `carline-${log.date}.csv` }).click();
    URL.revokeObjectURL(url);
  };

  return (
    <Stack>
      <Group align="flex-end">
        <TextInput type="date" label="Day" value={date} onChange={(e) => e.currentTarget.value && setDate(e.currentTarget.value)} max={today} />
        <Button variant="default" leftSection={<IconDownload size={16} aria-hidden />} disabled={!log} onClick={exportCsv}>Download CSV</Button>
      </Group>

      {log === undefined && <Text c="dimmed">Loading…</Text>}
      {log === null && <Text c="dimmed">No log for {date}. Logs are written at the 4:00 PM close-out on school days.</Text>}
      {log && (
        <>
          <SimpleGrid cols={{ base: 2, sm: 5 }}>
            {[["cars", log.counts.cars], ["car riders", log.counts.carRiders], ["picked up", log.counts.pickedUp], ["not picked up", log.counts.notPickedUp], ["changes", log.counts.changes]].map(([l, v]) => (
              <div key={l as string}><Text fz={28} fw={800}>{v}</Text><Text c="dimmed" size="sm">{l}</Text></div>
            ))}
          </SimpleGrid>
          {log.counts.notPickedUp > 0 && <Alert color="red" title={`${log.counts.notPickedUp} not picked up`}>See the rows marked "Not picked up" below.</Alert>}

          <Title order={2} fz="h4">Handoffs</Title>
          <Table.ScrollContainer minWidth={620}>
            <Table striped>
              <Table.Thead><Table.Tr><Table.Th>Student</Table.Th><Table.Th>Car</Table.Th><Table.Th>Status</Table.Th><Table.Th>Time</Table.Th><Table.Th>Confirmed by</Table.Th><Table.Th /></Table.Tr></Table.Thead>
              <Table.Tbody>
                {riders.map((p) => (
                  <Table.Tr key={p.studentId}>
                    <Table.Td>{name(p.studentId)}</Table.Td>
                    <Table.Td>{car(p.plannedFamilyId)}</Table.Td>
                    <Table.Td>{p.status === "picked_up" ? "Picked up" : p.status === "not_picked_up" ? <Badge color="red">Not picked up</Badge> : p.status}</Table.Td>
                    <Table.Td>{t(p.confirmedAt)}</Table.Td>
                    <Table.Td>{p.confirmedBy?.name ?? ""}</Table.Td>
                    <Table.Td>{p.changed && <Badge color="grape" variant="light">Changed</Badge>} {p.late && <Badge color="orange" variant="light">Late</Badge>}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>

          <Title order={2} fz="h4">Same-day changes</Title>
          {log.changes.length === 0 ? <Text c="dimmed">None.</Text> : (
            <Table>
              <Table.Tbody>
                {log.changes.map((c, i) => (
                  <Table.Tr key={i}>
                    <Table.Td>{t(c.createdAt)}</Table.Td><Table.Td>{name(c.studentId)}</Table.Td>
                    <Table.Td>{c.newMode === "car" ? `Car ${car(c.newFamilyId)}` : MODE_LABEL[c.newMode]}</Table.Td>
                    <Table.Td>{c.note}</Table.Td><Table.Td>{c.requestedBy?.name}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          )}

          <Title order={2} fz="h4">Cars, in arrival order</Title>
          <Table>
            <Table.Tbody>
              {log.queue.map((q) => (
                <Table.Tr key={q.familyId}>
                  <Table.Td>{t(q.scannedAt)}</Table.Td><Table.Td fw={700}>Car {q.carNumber}</Table.Td>
                  <Table.Td>{q.source === "qr" ? "Scanned" : "Typed"} by {q.scannedBy?.name}</Table.Td><Table.Td>{q.status}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </>
      )}
    </Stack>
  );
}
