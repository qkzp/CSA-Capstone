import type { Firestore } from "firebase-admin/firestore";

// Schedules need a fixed time zone at deploy time; it must match the school doc.
export const SCHOOL_TZ = "America/New_York";
export const DEFAULT_CUTOFF = "14:00";

export interface SchoolSettings {
  timezone: string;
  cutoff: string;
  keepHistory: boolean;
}

export async function loadSchool(db: Firestore, schoolId: string): Promise<SchoolSettings> {
  const snap = await db.doc(`schools/${schoolId}`).get();
  const d = snap.data() ?? {};
  return {
    timezone: typeof d.timezone === "string" ? d.timezone : SCHOOL_TZ,
    cutoff: typeof d.cutoff === "string" && /^\d{2}:\d{2}$/.test(d.cutoff) ? d.cutoff : DEFAULT_CUTOFF,
    keepHistory: d.keepHistory === true,
  };
}

export const paths = {
  school: (s: string) => `schools/${s}`,
  day: (s: string, date: string) => `schools/${s}/days/${date}`,
  pickups: (s: string, date: string) => `schools/${s}/days/${date}/pickups`,
  queue: (s: string, date: string) => `schools/${s}/days/${date}/queue`,
  changes: (s: string, date: string) => `schools/${s}/days/${date}/changes`,
  log: (s: string, date: string) => `schools/${s}/logs/${date}`,
};
