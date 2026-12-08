import type { Timestamp } from "firebase/firestore";

export type Mode = "car" | "bus" | "walker" | "aftercare";
export type QueueStatus = "called" | "walking" | "picked_up";
export type PickupStatus = "pending" | "picked_up" | "not_picked_up";
export type DayStatus = "open" | "locked" | "closed";

export interface Family {
  id: string;
  carNumber: number;
  tagCode: string;
  guardians: string[];
  studentIds: string[];
}

export interface Student {
  id: string;
  name: string;
  grade: string;
  homeroom: string;
  familyId: string;
  defaultMode: Mode;
  photoPath?: string;
}

export interface Day {
  status: DayStatus;
  cutoff: string;
  cutoffAt: Timestamp;
  notPickedUpCount?: number;
}

export interface QueueEntry {
  id: string; // = familyId
  familyId: string;
  carNumber: number;
  scannedAt: Timestamp | null; // null while an offline scan hasn't synced
  scannedBy: string;
  status: QueueStatus;
  source: "qr" | "manual";
  statusUpdatedAt?: Timestamp;
  pendingSync: boolean;
}

export interface Pickup {
  id: string; // = studentId
  mode: Mode;
  plannedFamilyId: string | null;
  status: PickupStatus;
  changedAt?: Timestamp;
  changeNote?: string | null;
  confirmedAt?: Timestamp;
  confirmedBy?: string;
  late?: boolean;
  pendingSync: boolean;
}

export interface Change {
  id: string;
  studentId: string;
  newMode: Mode;
  newFamilyId?: string;
  note?: string;
  requestedBy: string;
  createdAt: Timestamp | null;
}

export const MODE_LABEL: Record<Mode, string> = {
  car: "Car rider",
  bus: "Bus",
  walker: "Walker",
  aftercare: "Aftercare",
};
