// Pure logic for "who goes in which car today". No Firebase imports: unit-tested.
import type { Family, Pickup, QueueEntry, Student } from "../types";

export interface Rider { student: Student; pickup: Pickup; changed: boolean }

export interface CarCard {
  entry: QueueEntry;
  family: Family | undefined;
  /** Children going home in THIS car today (includes kids from other families sent via a same-day change). */
  riders: Rider[];
  /** This family's own children who are NOT going in this car today (changed to bus/walker/another car). */
  notInThisCar: Rider[];
}

const byName = (a: Rider, b: Rider) => a.student.name.localeCompare(b.student.name);

export function ridersForFamily(
  familyId: string,
  pickups: Map<string, Pickup>,
  students: Map<string, Student>,
  families: Map<string, Family>,
): { riders: Rider[]; notInThisCar: Rider[] } {
  const riders: Rider[] = [];
  for (const p of pickups.values()) {
    if (p.mode !== "car" || p.plannedFamilyId !== familyId) continue;
    const s = students.get(p.id);
    if (s) riders.push({ student: s, pickup: p, changed: p.changedAt != null });
  }
  const notInThisCar: Rider[] = [];
  for (const sid of families.get(familyId)?.studentIds ?? []) {
    const p = pickups.get(sid);
    const s = students.get(sid);
    if (!p || !s) continue;
    if (p.mode !== "car" || p.plannedFamilyId !== familyId) notInThisCar.push({ student: s, pickup: p, changed: p.changedAt != null });
  }
  return { riders: riders.sort(byName), notInThisCar: notInThisCar.sort(byName) };
}

/** Queue in arrival order. Offline scans (no server time yet) go last, in local order. */
export function buildCarCards(
  queue: QueueEntry[],
  pickups: Map<string, Pickup>,
  students: Map<string, Student>,
  families: Map<string, Family>,
): CarCard[] {
  const t = (e: QueueEntry) => e.scannedAt?.toMillis() ?? Number.MAX_SAFE_INTEGER;
  return [...queue]
    .sort((a, b) => t(a) - t(b))
    .map((entry) => ({ entry, family: families.get(entry.familyId), ...ridersForFamily(entry.familyId, pickups, students, families) }));
}

/** "Every car rider for this car is released" -> the queue entry can become picked_up. */
export function allReleased(riders: Rider[]): boolean {
  return riders.length > 0 && riders.every((r) => r.pickup.status === "picked_up");
}

/** Accept "42", " 42 ", "#42", "car 42". Returns null for anything else. */
export function parseCarNumber(input: string): number | null {
  const m = input.trim().toLowerCase().replace(/^(car\s*)?#?/, "");
  if (!/^\d{1,3}$/.test(m)) return null;
  const n = Number(m);
  return n >= 1 && n <= 100 ? n : null;
}
