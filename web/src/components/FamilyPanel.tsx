import { Alert, Badge, Group, Paper, Stack, Text, Title } from "@mantine/core";
import { IconCar } from "@tabler/icons-react";
import { useData } from "../data/DataProvider";
import { ridersForFamily } from "../lib/carline";
import { MODE_LABEL, type Family } from "../types";
import { ChangedBadge, PickupBadge, StatusBadge } from "./badges";
import { StudentPhoto } from "./StudentPhoto";

/** Number lookup result: every child in this car today, across all grades (siblings). */
export function FamilyPanel({ family }: { family: Family }) {
  const { pickups, students, families, queueByFamily, day } = useData();
  const { riders, notInThisCar } = ridersForFamily(family.id, pickups, students, families);
  const entry = queueByFamily.get(family.id);
  const noPlan = day === null;

  // Before today's plan exists, fall back to the roster's default for this family.
  const fallback = noPlan ? family.studentIds.map((id) => students.get(id)).filter((s) => s !== undefined) : [];

  return (
    <Paper withBorder p="md" radius="md">
      <Stack gap="sm">
        <Group justify="space-between" wrap="nowrap">
          <Group gap="xs">
            <IconCar size={28} aria-hidden />
            <Title order={2} fz={36} style={{ fontVariantNumeric: "tabular-nums" }}>Car {family.carNumber}</Title>
          </Group>
          {entry && <StatusBadge status={entry.status} size="lg" />}
        </Group>
        {family.guardians.length > 0 && <Text c="dimmed">Pickup: {family.guardians.join(", ")}</Text>}

        {!noPlan && riders.length === 0 && (
          <Alert color="red" title="No car riders for this car today">
            Every child in this family is going home another way today. Check with the office before releasing anyone.
          </Alert>
        )}

        {riders.map(({ student, pickup, changed }) => (
          <Group key={student.id} wrap="nowrap" align="center">
            <StudentPhoto student={student} size={56} />
            <div style={{ flex: 1 }}>
              <Text fw={700} fz="lg">{student.name}</Text>
              <Text size="sm" c="dimmed">Grade {student.grade} · Room {student.homeroom}</Text>
              {changed && pickup.changeNote && <Text size="sm">Note: {pickup.changeNote}</Text>}
            </div>
            <Stack gap={4} align="flex-end">
              <PickupBadge status={pickup.status} />
              {changed && <ChangedBadge size="sm" />}
            </Stack>
          </Group>
        ))}

        {fallback.map((s) => (
          <Group key={s.id} wrap="nowrap">
            <StudentPhoto student={s} size={56} />
            <div style={{ flex: 1 }}>
              <Text fw={700}>{s.name}</Text>
              <Text size="sm" c="dimmed">Grade {s.grade} · usually {MODE_LABEL[s.defaultMode].toLowerCase()}</Text>
            </div>
          </Group>
        ))}

        {notInThisCar.length > 0 && (
          <Stack gap={4}>
            <Text fw={600} size="sm">Not going in this car today:</Text>
            {notInThisCar.map(({ student, pickup }) => {
              const other = pickup.plannedFamilyId ? families.get(pickup.plannedFamilyId) : undefined;
              return (
                <Group key={student.id} gap="xs">
                  <Text size="sm">{student.name}:</Text>
                  <Badge variant="light" color="gray">
                    {pickup.mode === "car" && other ? `Car ${other.carNumber}` : MODE_LABEL[pickup.mode]}
                  </Badge>
                  {pickup.changedAt && <ChangedBadge size="xs" />}
                </Group>
              );
            })}
          </Stack>
        )}
      </Stack>
    </Paper>
  );
}
