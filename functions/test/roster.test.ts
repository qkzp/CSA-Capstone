import { describe, expect, test } from "vitest";
import { makeTagCode, parseRoster, planImport, type ExistingFamily } from "../src/roster.js";

const HEADER = "family_id,student_id,student_name,grade,homeroom,default_mode,guardians,car_number";
const csv = (...rows: string[]) => [HEADER, ...rows].join("\n");
const opts = { removeMissing: false, tagPrefix: "MOT" };

describe("parse + validate", () => {
  test("groups siblings into one family and normalizes grades", () => {
    const p = parseRoster(csv(
      "H1,S1,Ava Test,KG,K-A,car,Pat Test;Grandma Test,",
      "H1,S2,Ben Test,Grade 6,6-B,car,Pat Test,",
      "H2,S3,Cy Test,3,3-A,Walker,,",
    ));
    expect(p.errors).toEqual([]);
    expect(p.families.get("H1")).toMatchObject({ studentIds: ["S1", "S2"], guardians: ["Pat Test", "Grandma Test"] });
    expect(p.students.map((s) => s.grade)).toEqual(["K", "6", "3"]);
    expect(p.students[2].defaultMode).toBe("walker");
  });

  test("reports every bad row with its spreadsheet row number and column", () => {
    const p = parseRoster(csv(
      "H1,S1,Ava,9,K-A,car,,",
      "H1,S2,,1,1-A,helicopter,,",
      "H 2,S1,Dup,2,2-A,car,,101",
    ));
    const at = (row: number, column: string) => p.errors.some((e) => e.row === row && e.column === column);
    expect(at(2, "grade")).toBe(true);
    expect(at(3, "student_name")).toBe(true);
    expect(at(3, "default_mode")).toBe(true);
    expect(at(4, "family_id")).toBe(true);
    expect(at(4, "student_id")).toBe(true); // duplicate S1
    expect(at(4, "car_number")).toBe(true);
  });

  test("handles quoted commas, BOM and Windows line endings", () => {
    const p = parseRoster("﻿" + csv('H1,S1,"Smith, Jr., Al",4,4-A,car,"Doe, Jane",').replace(/\n/g, "\r\n"));
    expect(p.errors).toEqual([]);
    expect(p.students[0].name).toBe("Smith, Jr., Al");
    expect(p.families.get("H1")!.guardians).toEqual(["Doe, Jane"]);
  });

  test("extra columns (address, birth date...) are ignored and reported, never stored", () => {
    const p = parseRoster("family_id,student_id,student_name,grade,homeroom,default_mode,address,dob\nH1,S1,Ava,1,1-A,car,1 Main St,2019-01-01");
    expect(p.errors).toEqual([]);
    expect(p.ignoredColumns).toEqual(["address", "dob"]);
    expect(Object.keys(p.students[0])).not.toContain("address");
  });

  test("missing required columns is one clear error", () => {
    const p = parseRoster("family_id,student_name\nH1,Ava");
    expect(p.errors).toHaveLength(1);
    expect(p.errors[0].message).toMatch(/student_id/);
  });

  test("two families can't share a car number; one family can't have two", () => {
    const p = parseRoster(csv("H1,S1,A,1,1-A,car,,5", "H2,S2,B,1,1-A,car,,5", "H3,S3,C,1,1-A,car,,6", "H3,S4,D,1,1-A,car,,7"));
    expect(p.errors.map((e) => e.message).join(" ")).toMatch(/Car 5 is given to both H1 and H2/);
    expect(p.errors.map((e) => e.message).join(" ")).toMatch(/two car numbers/);
  });
});

describe("planning car numbers and tags", () => {
  test("new families get the lowest free numbers and fresh unguessable tags", () => {
    const plan = planImport(parseRoster(csv("H1,S1,A,1,1-A,car,,", "H2,S2,B,1,1-A,car,,")), [], [], opts);
    expect(plan.errors).toEqual([]);
    expect(plan.families.map((f) => f.carNumber).sort()).toEqual([1, 2]);
    for (const f of plan.families) expect(f.tagCode).toMatch(new RegExp(`^MOT-${f.carNumber}-[A-Za-z0-9]{8}$`));
  });

  test("existing families keep their number and printed tag year to year", () => {
    const existing: ExistingFamily[] = [{ id: "H1", carNumber: 42, tagCode: "MOT-42-keepMe12" }];
    const plan = planImport(parseRoster(csv("H1,S1,A,1,1-A,car,,", "H9,S2,B,1,1-A,car,,")), existing, [], opts);
    const h1 = plan.families.find((f) => f.id === "H1")!;
    expect(h1).toMatchObject({ carNumber: 42, tagCode: "MOT-42-keepMe12", newTag: false });
    expect(plan.families.find((f) => f.id === "H9")!.carNumber).toBe(1);
    expect(plan.summary.tagsToPrint).toBe(1);
  });

  test("an explicit CSV number wins; a family that loses its number gets a new one and a new tag", () => {
    const existing: ExistingFamily[] = [{ id: "H1", carNumber: 5, tagCode: "MOT-5-oldTag123" }];
    const plan = planImport(parseRoster(csv("H1,S1,A,1,1-A,car,,", "H2,S2,B,1,1-A,car,,5")), existing, [], opts);
    expect(plan.errors).toEqual([]);
    expect(plan.families.find((f) => f.id === "H2")!.carNumber).toBe(5);
    const h1 = plan.families.find((f) => f.id === "H1")!;
    expect(h1.carNumber).not.toBe(5);
    expect(h1.newTag).toBe(true);
  });

  test("won't steal a number from a family that isn't in the file (unless removing missing families)", () => {
    const existing: ExistingFamily[] = [{ id: "OLD", carNumber: 7, tagCode: "MOT-7-oldTag123" }];
    const rows = csv("H1,S1,A,1,1-A,car,,7");
    expect(planImport(parseRoster(rows), existing, [], opts).errors[0].message).toMatch(/already belongs to family OLD/);
    const withRemoval = planImport(parseRoster(rows), existing, [{ id: "SX", familyId: "OLD" }], { ...opts, removeMissing: true });
    expect(withRemoval.errors).toEqual([]);
    expect(withRemoval.removeFamilies.map((f) => f.id)).toEqual(["OLD"]);
    expect(withRemoval.removeStudents.map((s) => s.id)).toEqual(["SX"]);
  });

  test("more than 100 families is an error, not a silent overflow", () => {
    const rows = Array.from({ length: 101 }, (_, i) => `H${i},S${i},Kid,1,1-A,car,,`);
    expect(planImport(parseRoster(csv(...rows)), [], [], opts).errors.some((e) => /No car numbers left/.test(e.message))).toBe(true);
  });

  test("tag codes are random", () => {
    const codes = new Set(Array.from({ length: 500 }, () => makeTagCode("MOT", 1)));
    expect(codes.size).toBe(500);
  });
});
