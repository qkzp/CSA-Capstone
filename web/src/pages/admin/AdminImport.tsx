import { useState } from "react";
import { Alert, Anchor, Button, Checkbox, FileInput, Group, List, Paper, Stack, Table, Text, Title } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconFileTypeCsv } from "@tabler/icons-react";
import { errorMessage, importRoster, type ImportResponse } from "../../data/actions";
import { href } from "../../lib/router";

const TEMPLATE = [
  "family_id,student_id,student_name,grade,homeroom,default_mode,guardians,car_number",
  "H1001,S2001,Example Student,K,K-A,car,Example Parent;Example Grandparent,",
  "H1001,S2002,Example Sibling,6,6-B,car,Example Parent,",
  "H1002,S2003,Another Example,3,3-A,walker,,",
].join("\n");

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob([TEMPLATE], { type: "text/csv" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: "roster-template.csv" });
  a.click();
  URL.revokeObjectURL(url);
}

/** Two-step import: check the whole file (nothing saved), then import if it's clean. */
export function AdminImport() {
  const [file, setFile] = useState<File | null>(null);
  const [csv, setCsv] = useState<string | null>(null);
  const [removeMissing, setRemoveMissing] = useState(false);
  const [report, setReport] = useState<ImportResponse | null>(null);
  const [busy, setBusy] = useState<"check" | "import" | null>(null);

  const pick = async (f: File | null) => {
    setFile(f); setReport(null);
    setCsv(f ? await f.text() : null);
  };

  const call = async (commit: boolean) => {
    if (!csv) return;
    setBusy(commit ? "import" : "check");
    try {
      const res = await importRoster({ csv, commit, removeMissing });
      setReport(res.data);
      if (res.data.committed) notifications.show({ color: "green", message: "Roster imported." });
    } catch (e) {
      notifications.show({ color: "red", title: "Import failed", message: errorMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  const s = report?.summary;
  return (
    <Stack maw={860}>
      <Alert color="yellow" title="Use made-up data until the school approves">
        Don't import real student names until the school/district has approved this app (FERPA).
      </Alert>
      <Paper withBorder p="md" radius="md">
        <Stack>
          <Text>
            Export from the student information system or a spreadsheet as CSV with these columns:{" "}
            <b>family_id, student_id, student_name, grade, homeroom, default_mode</b>, and optionally <b>guardians</b> (separate names with ;) and <b>car_number</b>.
            Leave car_number blank to keep last year's number, or to get the next free one. Any other columns are ignored and never stored.{" "}
            <Anchor component="button" onClick={downloadTemplate}>Download a template</Anchor>.
          </Text>
          <FileInput label="Roster file" placeholder="Choose a .csv file" accept=".csv,text/csv" value={file} onChange={pick} leftSection={<IconFileTypeCsv size={18} aria-hidden />} clearable />
          <Checkbox
            label="Remove families and students that aren't in this file"
            description="Use for the start-of-year import of the full roster. Their photos are deleted too."
            checked={removeMissing} onChange={(e) => { setRemoveMissing(e.currentTarget.checked); setReport(null); }}
          />
          <Group>
            <Button onClick={() => call(false)} disabled={!csv} loading={busy === "check"}>Check file</Button>
            <Button color="green" onClick={() => call(true)} disabled={!report || report.errorCount > 0 || report.committed} loading={busy === "import"}>
              Import
            </Button>
          </Group>
        </Stack>
      </Paper>

      {report && s && (
        <Paper withBorder p="md" radius="md">
          <Stack>
            <Title order={2} fz="h3">{report.committed ? "Imported" : report.errorCount ? `${report.errorCount} problem${report.errorCount === 1 ? "" : "s"} to fix` : "Ready to import"}</Title>
            <List>
              <List.Item>Families: {s.familiesNew} new, {s.familiesUpdated} updated{s.familiesToRemove ? `, ${s.familiesToRemove} removed` : ""}</List.Item>
              <List.Item>Students: {s.studentsNew} new, {s.studentsUpdated} updated{s.studentsToRemove ? `, ${s.studentsToRemove} removed` : ""}</List.Item>
              <List.Item>Car tags to print: {s.tagsToPrint}</List.Item>
            </List>
            {report.ignoredColumns.length > 0 && (
              <Alert color="blue" title="Columns ignored (not stored)">{report.ignoredColumns.join(", ")}</Alert>
            )}
            {report.newTags.length > 0 && (
              <Alert color="orange" title="These families changed car number">
                Their old tags no longer work: cars {report.newTags.map((t) => t.carNumber).join(", ")}.
              </Alert>
            )}
            {report.errorCount > 0 && (
              <Table.ScrollContainer minWidth={500}>
                <Table striped>
                  <Table.Thead><Table.Tr><Table.Th>Row</Table.Th><Table.Th>Column</Table.Th><Table.Th>Problem</Table.Th></Table.Tr></Table.Thead>
                  <Table.Tbody>
                    {report.errors.map((e, i) => (
                      <Table.Tr key={i}><Table.Td>{e.row || "-"}</Table.Td><Table.Td>{e.column}</Table.Td><Table.Td>{e.message}</Table.Td></Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
                {report.errorCount > report.errors.length && <Text size="sm" c="dimmed">Showing the first {report.errors.length}.</Text>}
              </Table.ScrollContainer>
            )}
            {report.committed && s.tagsToPrint > 0 && <Button component="a" href={href("tags")} variant="light">Print car tags</Button>}
          </Stack>
        </Paper>
      )}
    </Stack>
  );
}
