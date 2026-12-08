// Unit tests for the web app's pure dismissal logic (no emulator needed).
import { describe, expect, test } from "vitest";
import { allReleased, buildCarCards, parseCarNumber, ridersForFamily } from "../../web/src/lib/carline.ts";

const ts = (ms) => ({ toMillis: () => ms });
const families = new Map([
  ["famA", { id: "famA", carNumber: 1, tagCode: "MOT-1-x", guardians: [], studentIds: ["s1", "s2"] }],
  ["famG", { id: "famG", carNumber: 9, tagCode: "MOT-9-x", guardians: ["Grandma"], studentIds: ["s3"] }],
]);
const students = new Map([
  ["s1", { id: "s1", name: "Ava", grade: "K", homeroom: "K", familyId: "famA", defaultMode: "car" }],
  ["s2", { id: "s2", name: "Ben", grade: "6", homeroom: "6", familyId: "famA", defaultMode: "car" }],
  ["s3", { id: "s3", name: "Cy", grade: "3", homeroom: "3", familyId: "famG", defaultMode: "car" }],
]);

describe("who rides in which car", () => {
  test("a same-day change moves a child from their own family's car to grandma's car", () => {
    const pickups = new Map([
      ["s1", { id: "s1", mode: "car", plannedFamilyId: "famG", status: "pending", changedAt: ts(1) }],
      ["s2", { id: "s2", mode: "car", plannedFamilyId: "famA", status: "pending" }],
      ["s3", { id: "s3", mode: "car", plannedFamilyId: "famG", status: "pending" }],
    ]);
    const own = ridersForFamily("famA", pickups, students, families);
    expect(own.riders.map((r) => r.student.name)).toEqual(["Ben"]);
    expect(own.notInThisCar.map((r) => [r.student.name, r.changed])).toEqual([["Ava", true]]);
    const grandma = ridersForFamily("famG", pickups, students, families);
    expect(grandma.riders.map((r) => [r.student.name, r.changed])).toEqual([["Ava", true], ["Cy", false]]);
  });

  test("a walker today isn't listed as a rider but is shown as 'not in this car'", () => {
    const pickups = new Map([
      ["s1", { id: "s1", mode: "walker", plannedFamilyId: null, status: "pending", changedAt: ts(1) }],
      ["s2", { id: "s2", mode: "car", plannedFamilyId: "famA", status: "pending" }],
    ]);
    const r = ridersForFamily("famA", pickups, students, families);
    expect(r.riders.map((x) => x.student.id)).toEqual(["s2"]);
    expect(r.notInThisCar.map((x) => x.student.id)).toEqual(["s1"]);
  });

  test("queue is in arrival order; unsynced offline scans go last", () => {
    const q = [
      { id: "famG", familyId: "famG", carNumber: 9, scannedAt: null, status: "called" },
      { id: "famA", familyId: "famA", carNumber: 1, scannedAt: ts(5), status: "called" },
    ];
    expect(buildCarCards(q, new Map(), students, families).map((c) => c.entry.carNumber)).toEqual([1, 9]);
  });

  test("a car is done only when it has riders and all are picked up", () => {
    expect(allReleased([])).toBe(false);
    expect(allReleased([{ pickup: { status: "picked_up" } }, { pickup: { status: "pending" } }])).toBe(false);
    expect(allReleased([{ pickup: { status: "picked_up" } }])).toBe(true);
  });
});

describe("manual car number entry", () => {
  test.each([["42", 42], [" 7 ", 7], ["#9", 9], ["Car 100", 100]])("%s -> %s", (input, n) => {
    expect(parseCarNumber(input)).toBe(n);
  });
  test.each(["0", "101", "4.5", "abc", "", "MOT-42-x"])("rejects %s", (input) => {
    expect(parseCarNumber(input)).toBeNull();
  });
});
