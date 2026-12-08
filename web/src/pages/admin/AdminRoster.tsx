import { useState } from "react";
import { Badge, FileButton, Button, Group, SegmentedControl, Stack, Table, Text, TextInput } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconSearch, IconUpload } from "@tabler/icons-react";
import { doc, updateDoc } from "firebase/firestore";
import { ref, uploadBytes } from "firebase/storage";
import { db, schoolPath, storage } from "../../firebase";
import { useData } from "../../data/DataProvider";
import { forgetPhoto } from "../../data/usePhoto";
import { errorMessage } from "../../data/actions";
import { StudentPhoto } from "../../components/StudentPhoto";
import { MODE_LABEL, type Student } from "../../types";

/**
 * Shrink to max 480 px JPEG before upload: plenty for a face check, ~40 KB
 * instead of a multi-MB phone photo (less to store, faster on a weak signal).
 * Re-encoding through a canvas also strips EXIF data such as GPS location.
 */
async function toSmallJpeg(file: File, max = 480): Promise<Blob> {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode failed"))), "image/jpeg", 0.82));
}

function PhotoUpload({ student }: { student: Student }) {
  const [busy, setBusy] = useState(false);
  const upload = async (file: File | null) => {
    if (!file) return;
    setBusy(true);
    try {
      const path = schoolPath("students", student.id, "photo.jpg");
      await uploadBytes(ref(storage, path), await toSmallJpeg(file), { contentType: "image/jpeg" });
      forgetPhoto(path);
      await updateDoc(doc(db, schoolPath("students", student.id)), { photoPath: path });
      notifications.show({ color: "green", message: `Photo saved for ${student.name}` });
    } catch (e) {
      notifications.show({ color: "red", title: "Photo not saved", message: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <FileButton onChange={upload} accept="image/jpeg,image/png,image/webp">
      {(props) => (
        <Button {...props} size="xs" variant="default" loading={busy} leftSection={<IconUpload size={14} aria-hidden />} aria-label={`Upload photo for ${student.name}`}>
          {student.photoPath ? "Replace" : "Add photo"}
        </Button>
      )}
    </FileButton>
  );
}

export function AdminRoster() {
  const { students, families } = useData();
  const [view, setView] = useState<"students" | "families">("students");
  const [q, setQ] = useState("");
  const match = (text: string) => text.toLowerCase().includes(q.trim().toLowerCase());

  const studentRows = [...students.values()]
    .filter((s) => !q || match(s.name) || match(s.homeroom) || String(families.get(s.familyId)?.carNumber) === q.trim())
    .sort((a, b) => a.name.localeCompare(b.name));
  const familyRows = [...families.values()]
    .filter((f) => !q || String(f.carNumber) === q.trim() || f.guardians.some(match) || f.studentIds.some((id) => match(students.get(id)?.name ?? "")))
    .sort((a, b) => a.carNumber - b.carNumber);

  return (
    <Stack>
      <Group>
        <SegmentedControl value={view} onChange={(v) => setView(v as typeof view)} data={[{ value: "students", label: `Students (${students.size})` }, { value: "families", label: `Families (${families.size})` }]} />
        <TextInput placeholder="Search name, room or car number" leftSection={<IconSearch size={16} aria-hidden />} value={q} onChange={(e) => setQ(e.currentTarget.value)} aria-label="Search roster" style={{ flex: 1 }} />
      </Group>
      <Text size="sm" c="dimmed">To add or change students and families, use Import CSV. Photos are added here.</Text>

      {view === "students" ? (
        <Table.ScrollContainer minWidth={640}>
          <Table striped highlightOnHover>
            <Table.Thead><Table.Tr><Table.Th>Photo</Table.Th><Table.Th>Name</Table.Th><Table.Th>Grade</Table.Th><Table.Th>Room</Table.Th><Table.Th>Car</Table.Th><Table.Th>Usually</Table.Th><Table.Th /></Table.Tr></Table.Thead>
            <Table.Tbody>
              {studentRows.map((s) => (
                <Table.Tr key={s.id}>
                  <Table.Td><StudentPhoto student={s} size={40} /></Table.Td>
                  <Table.Td>{s.name}</Table.Td>
                  <Table.Td>{s.grade}</Table.Td>
                  <Table.Td>{s.homeroom}</Table.Td>
                  <Table.Td>{families.get(s.familyId)?.carNumber ?? "?"}</Table.Td>
                  <Table.Td><Badge variant="light">{MODE_LABEL[s.defaultMode]}</Badge></Table.Td>
                  <Table.Td><PhotoUpload student={s} /></Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      ) : (
        <Table.ScrollContainer minWidth={560}>
          <Table striped highlightOnHover>
            <Table.Thead><Table.Tr><Table.Th>Car</Table.Th><Table.Th>Guardians</Table.Th><Table.Th>Students</Table.Th><Table.Th>Family ID</Table.Th></Table.Tr></Table.Thead>
            <Table.Tbody>
              {familyRows.map((f) => (
                <Table.Tr key={f.id}>
                  <Table.Td fw={700}>{f.carNumber}</Table.Td>
                  <Table.Td>{f.guardians.join(", ")}</Table.Td>
                  <Table.Td>{f.studentIds.map((id) => students.get(id)?.name ?? id).join(", ")}</Table.Td>
                  <Table.Td><Text size="sm" c="dimmed">{f.id}</Text></Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
    </Stack>
  );
}
