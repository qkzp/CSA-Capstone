// Seeds the LOCAL EMULATOR with made-up data so you can click through the app.
// Usage (with `npm run emulators` running in another terminal): npm run seed
//
// Safety: refuses to run unless the project ID starts with "demo-", which the
// emulator treats as a fake project that can never reach real Firebase.
import { initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";

const PROJECT_ID = "demo-mot-carline";
const SCHOOL = "mot";
const TZ = "America/New_York";
const DOMAIN = "mot.test";

if (!PROJECT_ID.startsWith("demo-")) throw new Error("Refusing to seed a non-demo project.");
process.env.FIRESTORE_EMULATOR_HOST ??= "127.0.0.1:8080";

initializeApp({ projectId: PROJECT_ID });
const db = getFirestore();

// "YYYY-MM-DD" for today in the school's time zone (not the computer's).
function schoolDate(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

// The exact UTC instant of a local wall-clock time in TZ (handles daylight saving).
function zonedInstant(dateStr, hhmm) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = hhmm.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(new Date(guess)).map((p) => [p.type, p.value]),
  );
  const asIfUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return new Date(guess - (asIfUtc - guess));
}

// Made-up families. Kid tuple: [studentId, name, grade, homeroom, defaultMode?] (default "car").
const families = [
  { id: "fam-01", carNumber: 1, tagCode: "MOT-1-Q7xP2mKa", guardians: ["Alex Rivera"], kids: [["stu-01", "Mia Rivera", "K", "K-A"], ["stu-02", "Leo Rivera", "4", "4-B"]] },
  { id: "fam-03", carNumber: 3, guardians: ["Dana Brooks"], kids: [["stu-09", "Owen Brooks", "2", "2-B"], ["stu-10", "Lily Brooks", "6", "6-A"]] },
  { id: "fam-05", carNumber: 5, guardians: ["Morgan Silva"], kids: [["stu-11", "Lucas Silva", "K", "K-B"]] },
  { id: "fam-07", carNumber: 7, tagCode: "MOT-7-Zr8Lw3Nc", guardians: ["Jordan Chen", "Grandma Chen"], kids: [["stu-03", "Ivy Chen", "2", "2-A"]] },
  { id: "fam-09", carNumber: 9, guardians: ["Taylor Nguyen"], kids: [["stu-12", "Hana Nguyen", "3", "3-A"], ["stu-13", "Kai Nguyen", "5", "5-B"], ["stu-14", "Mai Nguyen", "8", "8-A"]] },
  { id: "fam-12", carNumber: 12, guardians: ["Jamie Fischer"], kids: [["stu-15", "Emma Fischer", "1", "1-A"]] },
  { id: "fam-14", carNumber: 14, guardians: ["Chris Adeyemi"], kids: [["stu-16", "Tobi Adeyemi", "4", "4-A"], ["stu-17", "Ada Adeyemi", "7", "7-B", "aftercare"]] },
  { id: "fam-18", carNumber: 18, guardians: ["Pat Kowalski"], kids: [["stu-18", "Nina Kowalski", "6", "6-B"]] },
  { id: "fam-21", carNumber: 21, guardians: ["Robin Haddad"], kids: [["stu-19", "Sami Haddad", "K", "K-A"], ["stu-20", "Layla Haddad", "3", "3-B"]] },
  { id: "fam-24", carNumber: 24, guardians: ["Jesse Moreau"], kids: [["stu-21", "Theo Moreau", "5", "5-A", "bus"]] },
  { id: "fam-27", carNumber: 27, guardians: ["Avery Lindqvist"], kids: [["stu-22", "Elsa Lindqvist", "2", "2-A"], ["stu-23", "Finn Lindqvist", "8", "8-B"]] },
  { id: "fam-30", carNumber: 30, guardians: ["Quinn O'Brien", "Grandpa O'Brien"], kids: [["stu-24", "Rory O'Brien", "1", "1-B"], ["stu-25", "Maeve O'Brien", "4", "4-B"]] },
  { id: "fam-33", carNumber: 33, guardians: ["Drew Castillo"], kids: [["stu-26", "Mateo Castillo", "7", "7-A"]] },
  { id: "fam-36", carNumber: 36, guardians: ["Sky Tanaka"], kids: [["stu-27", "Yuki Tanaka", "3", "3-A", "walker"]] },
  { id: "fam-42", carNumber: 42, tagCode: "MOT-42-x7Kp9QzA", guardians: ["Sam Okafor"], kids: [["stu-04", "Noah Okafor", "1", "1-C"], ["stu-05", "Zoe Okafor", "5", "5-A"], ["stu-06", "Eli Okafor", "8", "8-B"]] },
  { id: "fam-48", carNumber: 48, guardians: ["Reese Mensah"], kids: [["stu-28", "Kofi Mensah", "K", "K-B"], ["stu-29", "Ama Mensah", "2", "2-B"]] },
  { id: "fam-55", carNumber: 55, guardians: ["Cameron Weiss"], kids: [["stu-30", "Jonah Weiss", "6", "6-A"]] },
  { id: "fam-63", carNumber: 63, tagCode: "MOT-63-Hd4Tv9Ry", guardians: ["Casey Patel"], kids: [["stu-07", "Ava Patel", "3", "3-B"], ["stu-31", "Dev Patel", "7", "7-B"]] },
  { id: "fam-71", carNumber: 71, guardians: ["Logan Ivanova"], kids: [["stu-32", "Sasha Ivanova", "4", "4-A"], ["stu-33", "Mila Ivanova", "1", "1-A", "aftercare"]] },
  { id: "fam-84", carNumber: 84, guardians: ["Harper Diallo"], kids: [["stu-34", "Awa Diallo", "5", "5-B"], ["stu-35", "Musa Diallo", "8", "8-A", "walker"]] },
  { id: "fam-91", carNumber: 91, guardians: ["Emerson Clarke"], kids: [["stu-36", "Ruby Clarke", "2", "2-A"], ["stu-37", "Jack Clarke", "6", "6-B"]] },
  { id: "fam-99", carNumber: 99, tagCode: "MOT-99-Mb2Ke6Ws", guardians: ["Riley Novak"], kids: [["stu-08", "Max Novak", "7", "7-A"]] },
];

// Stable fake tag codes (so printed demo tags keep working after re-seeding).
const B62 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
for (const f of families) {
  if (f.tagCode) continue;
  let x = f.carNumber * 2654435761 >>> 0;
  let code = "";
  for (let i = 0; i < 8; i++) { x = (x * 1103515245 + 12345) >>> 0; code += B62[x % 62]; }
  f.tagCode = `MOT-${f.carNumber}-${code}`;
}

const staffInvites = [
  ["admin@" + DOMAIN, "admin", "Test Admin"],
  ["office@" + DOMAIN, "office", "Test Office"],
  ["gym@" + DOMAIN, "gym", "Test Gym"],
  ["scanner@" + DOMAIN, "scanner", "Test Scanner"],
];

const today = schoolDate();
const s = (p) => db.doc(`schools/${SCHOOL}/${p}`);

// Start today fresh each time (queue, handoffs, changes), so the demo can be re-run.
await db.recursiveDelete(s(`days/${today}`));
await db.recursiveDelete(s(`logs/${today}`)).catch(() => undefined);

const batch = db.batch();
batch.set(db.doc(`schools/${SCHOOL}`), { name: "MOT (demo data)", timezone: TZ, cutoff: "14:00" });
for (const [email, role, name] of staffInvites) {
  batch.set(s(`staffInvites/${email}`), { role, name, invitedBy: "seed-script", createdAt: Timestamp.now() });
}
const pickups = new Map();
for (const f of families) {
  batch.set(s(`families/${f.id}`), { carNumber: f.carNumber, tagCode: f.tagCode, guardians: f.guardians, studentIds: f.kids.map((k) => k[0]) });
  batch.set(s(`tags/${f.tagCode}`), { familyId: f.id, carNumber: f.carNumber });
  batch.set(s(`carNumbers/${f.carNumber}`), { familyId: f.id });
  for (const [id, name, grade, homeroom, mode = "car"] of f.kids) {
    batch.set(s(`students/${id}`), { name, grade, homeroom, familyId: f.id, defaultMode: mode });
    pickups.set(id, { mode, plannedFamilyId: mode === "car" ? f.id : null, status: "pending" });
  }
}

// Two same-day changes, so the "Changed today" badge shows up in the demo.
const minutesAgo = (m) => Timestamp.fromMillis(Date.now() - m * 60_000);
const changes = [
  { id: "demo-change-1", studentId: "stu-01", newMode: "car", newFamilyId: "fam-03", note: "Going home with the Brooks family today", at: minutesAgo(240) },
  { id: "demo-change-2", studentId: "stu-08", newMode: "walker", note: "Walker today", at: minutesAgo(200) },
];
for (const c of changes) {
  batch.set(s(`days/${today}/changes/${c.id}`), {
    studentId: c.studentId, newMode: c.newMode, ...(c.newFamilyId ? { newFamilyId: c.newFamilyId } : {}),
    note: c.note, requestedBy: "seed-script", createdAt: c.at,
  });
  // Applied here directly too (same result the trigger produces; it then sees a duplicate and does nothing).
  Object.assign(pickups.get(c.studentId), {
    mode: c.newMode, plannedFamilyId: c.newFamilyId ?? null, changedAt: c.at, lastChangeId: c.id, changeNote: c.note,
  });
}
for (const [id, p] of pickups) batch.set(s(`days/${today}/pickups/${id}`), p);

// A few cars already in line, so the gym display looks like dismissal is under way.
// Car 42 is left out on purpose: scan or type it yourself during the demo.
const inLine = [[9, "walking", 6], [30, "walking", 5], [3, "called", 4], [21, "called", 3], [12, "called", 2], [48, "called", 1]];
for (const [car, status, ago] of inLine) {
  const f = families.find((x) => x.carNumber === car);
  batch.set(s(`days/${today}/queue/${f.id}`), {
    familyId: f.id, carNumber: car, scannedAt: minutesAgo(ago), scannedBy: "seed-script", status, source: "qr",
    ...(status === "walking" ? { statusUpdatedAt: minutesAgo(ago - 1), statusUpdatedBy: "seed-script" } : {}),
  });
}

// Changes stay open for 2 hours from now, whatever time you run the demo.
batch.set(s(`days/${today}`), { status: "open", cutoff: "14:00", cutoffAt: Timestamp.fromMillis(Date.now() + 2 * 3600_000), timezone: TZ });

await batch.commit();
console.log(`Seeded ${families.length} families, ${pickups.size} students, ${inLine.length} cars in line, ${changes.length} changes for ${today}.`);
console.log(`Sign in (emulator Google popup -> "Add new account") as: ${staffInvites.map((i) => i[0]).join(", ")}`);
