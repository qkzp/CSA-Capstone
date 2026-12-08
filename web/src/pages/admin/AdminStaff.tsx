import { useEffect, useState } from "react";
import { ActionIcon, Button, Group, Paper, Select, Stack, Switch, Table, Text, TextInput, Title } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconTrash } from "@tabler/icons-react";
import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { ALLOWED_DOMAIN, auth, db, schoolPath } from "../../firebase";
import { errorMessage } from "../../data/actions";
import type { Role, Staff } from "../../auth/AuthProvider";

const ROLES: { value: Role; label: string }[] = [
  { value: "admin", label: "Admin" },
  { value: "office", label: "Office" },
  { value: "gym", label: "Gym" },
  { value: "scanner", label: "Scanner" },
];

interface Invite { id: string; role: Role; name: string }

export function AdminStaff() {
  const [staff, setStaff] = useState<(Staff & { id: string })[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role | null>("scanner");
  const me = auth.currentUser?.uid;

  useEffect(() => {
    const u1 = onSnapshot(collection(db, schoolPath("staff")), (s) => setStaff(s.docs.map((d) => ({ id: d.id, ...(d.data() as Staff) }))));
    const u2 = onSnapshot(collection(db, schoolPath("staffInvites")), (s) => setInvites(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Invite, "id">) }))));
    return () => { u1(); u2(); };
  }, []);

  const normalized = email.trim().toLowerCase();
  const emailError = normalized && ALLOWED_DOMAIN && !normalized.endsWith(`@${ALLOWED_DOMAIN}`) ? `Must be a @${ALLOWED_DOMAIN} school account` : null;

  const act = (p: Promise<unknown>, ok: string) =>
    p.then(() => notifications.show({ color: "green", message: ok }))
      .catch((e) => notifications.show({ color: "red", title: "Not saved", message: errorMessage(e) }));

  const invite = () => {
    if (!normalized || emailError || !role || !name.trim()) return;
    act(setDoc(doc(db, schoolPath("staffInvites", normalized)), { role, name: name.trim(), invitedBy: me, createdAt: serverTimestamp() }), `Invited ${name.trim()}`);
    setEmail(""); setName("");
  };

  return (
    <Stack maw={860}>
      <Paper withBorder p="md" radius="md">
        <Title order={2} fz="h4" mb="sm">Invite staff</Title>
        <Text size="sm" c="dimmed" mb="sm">They get access the first time they sign in with this school Google account.</Text>
        <Group align="flex-end">
          <TextInput label="School email" value={email} onChange={(e) => setEmail(e.currentTarget.value)} error={emailError} style={{ flex: 2 }} />
          <TextInput label="Name" value={name} onChange={(e) => setName(e.currentTarget.value)} style={{ flex: 2 }} />
          <Select label="Role" data={ROLES} value={role} onChange={(v) => setRole(v as Role)} allowDeselect={false} style={{ flex: 1 }} />
          <Button onClick={invite} disabled={!normalized || !!emailError || !name.trim()}>Invite</Button>
        </Group>
      </Paper>

      {invites.length > 0 && (
        <>
          <Title order={2} fz="h4">Waiting for first sign-in</Title>
          <Table>
            <Table.Tbody>
              {invites.map((i) => (
                <Table.Tr key={i.id}>
                  <Table.Td>{i.name}</Table.Td><Table.Td>{i.id}</Table.Td><Table.Td>{i.role}</Table.Td>
                  <Table.Td>
                    <ActionIcon size={44} variant="subtle" color="red" aria-label={`Cancel invite for ${i.name}`} onClick={() => act(deleteDoc(doc(db, schoolPath("staffInvites", i.id))), "Invite cancelled")}>
                      <IconTrash size={18} />
                    </ActionIcon>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </>
      )}

      <Title order={2} fz="h4">Staff</Title>
      <Table.ScrollContainer minWidth={560}>
        <Table striped>
          <Table.Thead><Table.Tr><Table.Th>Name</Table.Th><Table.Th>Email</Table.Th><Table.Th>Role</Table.Th><Table.Th>Access</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>
            {staff.sort((a, b) => a.name.localeCompare(b.name)).map((s) => (
              <Table.Tr key={s.id}>
                <Table.Td>{s.name}{s.id === me ? " (you)" : ""}</Table.Td>
                <Table.Td>{s.email}</Table.Td>
                <Table.Td>
                  <Select size="xs" data={ROLES} value={s.role} allowDeselect={false} disabled={s.id === me} aria-label={`Role for ${s.name}`}
                    onChange={(v) => v && act(updateDoc(doc(db, schoolPath("staff", s.id)), { role: v }), `${s.name} is now ${v}`)} />
                </Table.Td>
                <Table.Td>
                  <Switch checked={s.status === "active"} disabled={s.id === me} label={s.status === "active" ? "Active" : "Turned off"}
                    onChange={(e) => act(updateDoc(doc(db, schoolPath("staff", s.id)), { status: e.currentTarget.checked ? "active" : "disabled" }), "Access updated")} />
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Text size="sm" c="dimmed">Turning off access takes effect immediately on every device.</Text>
    </Stack>
  );
}
