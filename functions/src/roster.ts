// Roster CSV import: parse -> validate -> plan (pure, testable) -> apply.
// Only the columns below are read; anything else in the file (addresses, birth
// dates, phone numbers...) is ignored and reported, so it is never stored.
import { randomInt } from "node:crypto";
import { parse } from "csv-parse/sync";
import type { Firestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";

export const COLUMNS = ["family_id", "student_id", "student_name", "grade", "homeroom", "default_mode", "guardians", "car_number"] as const;
const REQUIRED = ["family_id", "student_id", "student_name", "grade", "homeroom", "default_mode"];
const MODES = ["car", "bus", "walker", "aftercare"];
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
export const MAX_CAR = 100;
const MAX_ROWS = 3000;

export interface RowError { row: number; column: string; message: string }

export interface CsvStudent {
  id: string; name: string; grade: string; homeroom: string; familyId: string; defaultMode: string;
}
export interface CsvFamily { id: string; guardians: string[]; studentIds: string[]; carNumber: number | null; firstRow: number }

export interface ParsedRoster {
  students: CsvStudent[];
  families: Map<string, CsvFamily>;
  errors: RowError[];
  ignoredColumns: string[];
}

function normalizeGrade(raw: string): string | null {
  const g = raw.trim().toUpperCase().replace(/^GRADE\s*/, "");
  if (["K", "KG", "0", "00"].includes(g)) return "K";
  const n = Number(g);
  return Number.isInteger(n) && n >= 1 && n <= 8 ? String(n) : null;
}

export function parseRoster(csvText: string): ParsedRoster {
  const errors: RowError[] = [];
  let records: Record<string, string>[];
  try {
    records = parse(csvText, {
      columns: (header: string[]) => header.map((h) => h.trim().toLowerCase().replace(/\s+/g, "_")),
      skip_empty_lines: true,
      trim: true,
      bom: true,
      relax_column_count: false,
    });
  } catch (err) {
    return { students: [], families: new Map(), errors: [{ row: 0, column: "", message: `Couldn't read the file as CSV: ${(err as Error).message}` }], ignoredColumns: [] };
  }
  if (records.length === 0) {
    return { students: [], families: new Map(), errors: [{ row: 0, column: "", message: "The file has no student rows." }], ignoredColumns: [] };
  }
  if (records.length > MAX_ROWS) {
    return { students: [], families: new Map(), errors: [{ row: 0, column: "", message: `Too many rows (${records.length}); the limit is ${MAX_ROWS}.` }], ignoredColumns: [] };
  }
  const header = Object.keys(records[0]);
  const missing = REQUIRED.filter((c) => !header.includes(c));
  if (missing.length) {
    return { students: [], families: new Map(), errors: [{ row: 1, column: missing.join(", "), message: `Missing required column(s): ${missing.join(", ")}` }], ignoredColumns: [] };
  }
  const ignoredColumns = header.filter((h) => !(COLUMNS as readonly string[]).includes(h));

  const students: CsvStudent[] = [];
  const families = new Map<string, CsvFamily>();
  const seenStudents = new Set<string>();

  records.forEach((r, i) => {
    const row = i + 2; // +1 for header, +1 for 1-based rows as seen in a spreadsheet
    const err = (column: string, message: string) => errors.push({ row, column, message });
    const familyId = r.family_id ?? "";
    const studentId = r.student_id ?? "";
    const name = (r.student_name ?? "").replace(/\s+/g, " ");
    const grade = normalizeGrade(r.grade ?? "");
    const homeroom = r.homeroom ?? "";
    const mode = (r.default_mode ?? "").toLowerCase();
    const guardians = (r.guardians ?? "").split(";").map((g) => g.trim()).filter(Boolean);
    const carRaw = r.car_number ?? "";
    let ok = true;

    if (!ID_RE.test(familyId)) { err("family_id", "Use 1-40 letters, numbers, - or _"); ok = false; }
    if (!ID_RE.test(studentId)) { err("student_id", "Use 1-40 letters, numbers, - or _"); ok = false; }
    else if (seenStudents.has(studentId)) { err("student_id", `Student ${studentId} appears more than once`); ok = false; }
    if (name.length < 1 || name.length > 100) { err("student_name", "Name is required (max 100 characters)"); ok = false; }
    if (!grade) { err("grade", `"${r.grade}" isn't a K-8 grade`); ok = false; }
    if (homeroom.length < 1 || homeroom.length > 40) { err("homeroom", "Homeroom is required (max 40 characters)"); ok = false; }
    if (!MODES.includes(mode)) { err("default_mode", `Use one of: ${MODES.join(", ")}`); ok = false; }
    if (guardians.length > 6 || guardians.some((g) => g.length > 80)) { err("guardians", "At most 6 names, separated by ;"); ok = false; }
    let car: number | null = null;
    if (carRaw !== "") {
      const n = Number(carRaw);
      if (!Number.isInteger(n) || n < 1 || n > MAX_CAR) { err("car_number", `Car number must be 1-${MAX_CAR}`); ok = false; }
      else car = n;
    }
    seenStudents.add(studentId);
    if (!ok) return;

    const fam = families.get(familyId) ?? { id: familyId, guardians: [], studentIds: [], carNumber: null, firstRow: row };
    if (car !== null) {
      if (fam.carNumber !== null && fam.carNumber !== car) err("car_number", `Family ${familyId} has two car numbers (${fam.carNumber} and ${car})`);
      fam.carNumber = car;
    }
    for (const g of guardians) if (!fam.guardians.includes(g)) fam.guardians.push(g);
    fam.studentIds.push(studentId);
    families.set(familyId, fam);
    students.push({ id: studentId, name, grade: grade!, homeroom, familyId, defaultMode: mode });
  });

  const carOwner = new Map<number, string>();
  for (const f of families.values()) {
    if (f.studentIds.length > 12) errors.push({ row: f.firstRow, column: "family_id", message: `Family ${f.id} has more than 12 students` });
    if (f.guardians.length > 6) errors.push({ row: f.firstRow, column: "guardians", message: `Family ${f.id} has more than 6 guardians` });
    if (f.carNumber !== null) {
      const other = carOwner.get(f.carNumber);
      if (other) errors.push({ row: f.firstRow, column: "car_number", message: `Car ${f.carNumber} is given to both ${other} and ${f.id}` });
      carOwner.set(f.carNumber, f.id);
    }
  }
  return { students, families, errors, ignoredColumns };
}

// ---------------------------------------------------------------------------

export interface ExistingFamily { id: string; carNumber: number; tagCode: string }
export interface ExistingStudent { id: string; familyId: string; photoPath?: string }

export interface PlannedFamily { id: string; carNumber: number; tagCode: string; guardians: string[]; studentIds: string[]; isNew: boolean; newTag: boolean; oldCarNumber?: number; oldTagCode?: string }

export interface ImportPlan {
  families: PlannedFamily[];
  students: CsvStudent[];
  removeFamilies: ExistingFamily[];
  removeStudents: ExistingStudent[];
  errors: RowError[];
  ignoredColumns: string[];
  summary: { familiesNew: number; familiesUpdated: number; studentsNew: number; studentsUpdated: number; familiesToRemove: number; studentsToRemove: number; tagsToPrint: number };
}

const B62 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
/** e.g. MOT-42-x7Kp9QzA. 8 random base-62 chars (~47 bits): not guessable from the car number. */
export function makeTagCode(prefix: string, carNumber: number): string {
  let r = "";
  for (let i = 0; i < 8; i++) r += B62[randomInt(B62.length)];
  return `${prefix}-${carNumber}-${r}`;
}

/**
 * Decide car numbers and tags. Rules:
 *  - A car number in the CSV wins.
 *  - Otherwise an existing family keeps its number (and its printed tag).
 *  - New families get the lowest free number.
 *  - A family whose number changes gets a new tag (the old printed tag is wrong).
 *  - Families/students missing from the CSV are removed only if removeMissing.
 */
export function planImport(
  parsed: ParsedRoster,
  existingFamilies: ExistingFamily[],
  existingStudents: ExistingStudent[],
  opts: { removeMissing: boolean; tagPrefix: string },
): ImportPlan {
  const errors = [...parsed.errors];
  const existing = new Map(existingFamilies.map((f) => [f.id, f]));
  const removeFamilies = opts.removeMissing ? existingFamilies.filter((f) => !parsed.families.has(f.id)) : [];
  const removeStudents = opts.removeMissing ? existingStudents.filter((s) => !parsed.students.some((p) => p.id === s.id)) : [];
  const removedIds = new Set(removeFamilies.map((f) => f.id));

  // Numbers held by families that will still exist but are not in this CSV.
  const used = new Map<number, string>();
  for (const f of existingFamilies) {
    if (!parsed.families.has(f.id) && !removedIds.has(f.id)) used.set(f.carNumber, f.id);
  }
  const want = new Map<string, number>();
  const csvFamilies = [...parsed.families.values()].sort((a, b) => a.id.localeCompare(b.id));
  const claim = (id: string, n: number) => { want.set(id, n); used.set(n, id); };

  // Pass 1: numbers written in the CSV.
  for (const f of csvFamilies) {
    if (f.carNumber === null) continue;
    const holder = used.get(f.carNumber);
    if (holder && holder !== f.id) {
      if (!parsed.families.has(holder)) {
        errors.push({ row: f.firstRow, column: "car_number", message: `Car ${f.carNumber} already belongs to family ${holder}, which isn't in this file. Tick "remove families not in the file" or pick another number.` });
      }
      continue; // duplicates inside the CSV were already reported by parseRoster
    }
    claim(f.id, f.carNumber);
  }
  // Pass 2: families that already have a number keep it (and keep their printed tag).
  for (const f of csvFamilies) {
    const old = existing.get(f.id);
    if (want.has(f.id) || f.carNumber !== null || !old) continue;
    if (!used.has(old.carNumber)) claim(f.id, old.carNumber);
  }
  // Pass 3: everyone else gets the lowest free number.
  let next = 1;
  for (const f of csvFamilies) {
    if (want.has(f.id) || f.carNumber !== null) continue;
    while (next <= MAX_CAR && used.has(next)) next++;
    if (next > MAX_CAR) {
      errors.push({ row: f.firstRow, column: "car_number", message: `No car numbers left (1-${MAX_CAR} are all in use)` });
      continue;
    }
    claim(f.id, next);
  }

  const families: PlannedFamily[] = [];
  for (const f of parsed.families.values()) {
    const carNumber = want.get(f.id);
    if (carNumber === undefined) continue;
    const old = existing.get(f.id);
    const keepTag = old && old.carNumber === carNumber;
    families.push({
      id: f.id, carNumber, guardians: f.guardians, studentIds: f.studentIds,
      tagCode: keepTag ? old.tagCode : makeTagCode(opts.tagPrefix, carNumber),
      isNew: !old, newTag: !keepTag, oldCarNumber: old?.carNumber, oldTagCode: old?.tagCode,
    });
  }

  const existingStudentIds = new Set(existingStudents.map((s) => s.id));
  return {
    families, students: parsed.students, removeFamilies, removeStudents, errors, ignoredColumns: parsed.ignoredColumns,
    summary: {
      familiesNew: families.filter((f) => f.isNew).length,
      familiesUpdated: families.filter((f) => !f.isNew).length,
      studentsNew: parsed.students.filter((s) => !existingStudentIds.has(s.id)).length,
      studentsUpdated: parsed.students.filter((s) => existingStudentIds.has(s.id)).length,
      familiesToRemove: removeFamilies.length,
      studentsToRemove: removeStudents.length,
      tagsToPrint: families.filter((f) => f.newTag).length,
    },
  };
}

/**
 * Write the plan. Deterministic doc IDs (from the CSV's family_id/student_id) make
 * this safe to re-run: a retry after a partial failure converges to the same state.
 */
export async function applyImport(db: Firestore, schoolId: string, plan: ImportPlan): Promise<void> {
  if (plan.errors.length) throw new Error("Refusing to apply a plan with errors");
  const s = (p: string) => db.doc(`schools/${schoolId}/${p}`);
  const w = db.bulkWriter();

  for (const f of plan.families) {
    if (f.oldTagCode && f.oldTagCode !== f.tagCode) w.delete(s(`tags/${f.oldTagCode}`));
    if (f.oldCarNumber !== undefined && f.oldCarNumber !== f.carNumber) w.delete(s(`carNumbers/${f.oldCarNumber}`));
  }
  for (const f of plan.removeFamilies) {
    w.delete(s(`families/${f.id}`));
    w.delete(s(`tags/${f.tagCode}`));
    w.delete(s(`carNumbers/${f.carNumber}`));
  }
  // Flush deletes before writing new lookups, so a car number freed by one family
  // and taken by another ends up pointing at the new family.
  await w.flush();

  for (const f of plan.families) {
    w.set(s(`families/${f.id}`), { carNumber: f.carNumber, tagCode: f.tagCode, guardians: f.guardians, studentIds: f.studentIds });
    w.set(s(`tags/${f.tagCode}`), { familyId: f.id, carNumber: f.carNumber });
    w.set(s(`carNumbers/${f.carNumber}`), { familyId: f.id });
  }
  for (const st of plan.students) {
    // merge keeps an uploaded photoPath; every other field is overwritten.
    w.set(s(`students/${st.id}`), { name: st.name, grade: st.grade, homeroom: st.homeroom, familyId: st.familyId, defaultMode: st.defaultMode }, { merge: true });
  }
  for (const st of plan.removeStudents) {
    w.delete(s(`students/${st.id}`));
  }
  await w.close();

  // Removed students' photos go too (data minimization).
  const bucket = getStorage().bucket();
  await Promise.all(plan.removeStudents.map((st) =>
    bucket.deleteFiles({ prefix: `schools/${schoolId}/students/${st.id}/` }).catch(() => undefined)));
}
