import { Box, Group, Stack, Text } from "@mantine/core";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useData } from "../data/DataProvider";
import { buildCarCards, type CarCard } from "../lib/carline";
import { clockTime, useNow } from "../lib/time";
import { useWakeLock } from "../lib/wakeLock";
import { CHANGED_COLOR, STATUS } from "../components/badges";
import { IconAlertTriangle } from "@tabler/icons-react";

// TV / projector view. Read-only. Designed for ~30 ft: the car number is the
// largest thing on screen; status is a color band WITH an icon and a word.
const BG = "#12233A";
const TILE = "#1B3150";
const SHOW_PICKED_UP_FOR_MS = 20_000; // picked-up cars fade out after 20 s

function Tile({ card }: { card: CarCard }) {
  const s = STATUS[card.entry.status];
  const anyChanged = card.riders.some((r) => r.changed) || card.notInThisCar.some((r) => r.changed);
  return (
    <Box
      role="group"
      style={{ background: TILE, borderRadius: 16, overflow: "hidden", borderTop: `14px solid ${s.color}` }}
      aria-label={`Car ${card.entry.carNumber}, ${s.label}`}
    >
      <Stack gap={4} p="md">
        <Group justify="space-between" align="flex-start" wrap="nowrap">
          <Text c="white" fw={800} lh={0.95} style={{ fontSize: "clamp(4rem, 8vw, 9rem)", fontVariantNumeric: "tabular-nums" }}>
            {card.entry.carNumber}
          </Text>
          <Group gap={8} wrap="nowrap" style={{ color: s.color }}>
            <s.Icon size={44} aria-hidden />
            <Text fw={800} fz={30} c={s.color}>{s.label}</Text>
          </Group>
        </Group>
        {card.riders.map((r) => (
          <Group key={r.student.id} gap="xs" wrap="nowrap">
            <Text c="white" fz={30} fw={600} truncate>{r.student.name}</Text>
            <Text c="gray.4" fz={24}>{r.student.grade === "K" ? "K" : `Gr ${r.student.grade}`}</Text>
          </Group>
        ))}
        {card.riders.length === 0 && <Text c="#FCA5A5" fz={26} fw={700}>No car riders today: check with office</Text>}
        {anyChanged && (
          <Group gap={8} mt={4}>
            <IconAlertTriangle size={30} color={CHANGED_COLOR} aria-hidden />
            <Text fz={24} fw={700} c={CHANGED_COLOR}>Changed today</Text>
          </Group>
        )}
      </Stack>
    </Box>
  );
}

export function GymDisplay() {
  const { queue, pickups, students, families, day } = useData();
  const now = useNow(5_000);
  const reduce = useReducedMotion();
  useWakeLock();

  const visible = queue.filter((e) =>
    e.status !== "picked_up" || now.getTime() - (e.statusUpdatedAt?.toMillis() ?? 0) < SHOW_PICKED_UP_FOR_MS);
  const cards = buildCarCards(visible, pickups, students, families);
  const waiting = queue.filter((e) => e.status !== "picked_up").length;
  const done = queue.length - waiting;

  return (
    <Box mih="100dvh" p="lg" style={{ background: BG }}>
      <Group justify="space-between" mb="lg">
        <Text component="h1" c="white" fz={40} fw={800} m={0}>Car line</Text>
        <Group gap="xl">
          {(["called", "walking", "picked_up"] as const).map((k) => (
            <Group key={k} gap={6} style={{ color: STATUS[k].color }}>
              {(() => { const I = STATUS[k].Icon; return <I size={28} aria-hidden />; })()}
              <Text fz={24} fw={700} c={STATUS[k].color}>{STATUS[k].label}</Text>
            </Group>
          ))}
          <Text c="gray.3" fz={28} fw={600} aria-label="Time">{clockTime(now)}</Text>
        </Group>
      </Group>

      {day === null && <Text c="gray.3" fz={32}>Today's dismissal plan isn't set up yet.</Text>}
      {day && cards.length === 0 && <Text c="gray.3" fz={32}>Waiting for the first car…</Text>}

      <Box
        aria-live="polite"
        style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))", gap: 20 }}
      >
        <AnimatePresence initial={false}>
          {cards.map((c) => (
            <motion.div
              key={c.entry.id}
              layout={!reduce}
              initial={reduce ? { opacity: 0 } : { opacity: 0, x: 60 }}
              animate={{ opacity: c.entry.status === "picked_up" ? 0.45 : 1, x: 0 }}
              exit={{ opacity: 0, scale: reduce ? 1 : 0.92 }}
              transition={{ duration: 0.35 }}
            >
              <Tile card={c} />
            </motion.div>
          ))}
        </AnimatePresence>
      </Box>

      <Text c="gray.4" fz={22} mt="lg">{waiting} waiting, {done} picked up</Text>
    </Box>
  );
}

export default GymDisplay;
