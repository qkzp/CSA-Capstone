import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { collection, doc, onSnapshot, type DocumentData, type QuerySnapshot } from "firebase/firestore";
import { db, schoolPath } from "../firebase";
import { schoolDate, useNow } from "../lib/time";
import type { Change, Day, Family, Pickup, QueueEntry, Student } from "../types";

// One set of live listeners for the whole app. At one-school scale (100 families,
// a few hundred students) the full roster plus today's data fits comfortably in
// memory, so every lookup (scan -> family -> kids) is instant and works offline
// from the local cache. Screens only READ from here; writes go through actions.ts.

export interface Data {
  date: string;
  rosterReady: boolean;
  families: Map<string, Family>;
  students: Map<string, Student>;
  familyByTag: Map<string, Family>;
  familyByCar: Map<number, Family>;
  day: Day | null | undefined; // undefined = loading, null = not set up
  queue: QueueEntry[];
  queueByFamily: Map<string, QueueEntry>;
  pickups: Map<string, Pickup>;
  changes: Change[];
  error: string | null;
}

const DataContext = createContext<Data | null>(null);

function mapSnap<T>(snap: QuerySnapshot<DocumentData>, withPending = false): Map<string, T> {
  const m = new Map<string, T>();
  snap.forEach((d) => m.set(d.id, { id: d.id, ...d.data({ serverTimestamps: "estimate" }), ...(withPending ? { pendingSync: d.metadata.hasPendingWrites } : {}) } as T));
  return m;
}

export function DataProvider({ children }: { children: ReactNode }) {
  const now = useNow(60_000);
  const date = schoolDate(now); // rolls over at midnight school time

  const [families, setFamilies] = useState<Map<string, Family> | null>(null);
  const [students, setStudents] = useState<Map<string, Student> | null>(null);
  const [day, setDay] = useState<Day | null | undefined>(undefined);
  const [queue, setQueue] = useState<Map<string, QueueEntry>>(new Map());
  const [pickups, setPickups] = useState<Map<string, Pickup>>(new Map());
  const [changes, setChanges] = useState<Change[]>([]);
  const [error, setError] = useState<string | null>(null);

  const onErr = (what: string) => (e: Error) => {
    console.error(what, e);
    setError(`Couldn't load ${what}. Check your connection, or ask the admin to check your access.`);
  };

  useEffect(() => {
    const u1 = onSnapshot(collection(db, schoolPath("families")), (s) => setFamilies(mapSnap(s)), onErr("families"));
    const u2 = onSnapshot(collection(db, schoolPath("students")), (s) => setStudents(mapSnap(s)), onErr("students"));
    return () => { u1(); u2(); };
  }, []);

  useEffect(() => {
    setDay(undefined);
    const base = schoolPath("days", date);
    const opts = { includeMetadataChanges: true };
    const u1 = onSnapshot(doc(db, base), (s) => setDay(s.exists() ? (s.data() as Day) : null), onErr("today's plan"));
    const u2 = onSnapshot(collection(db, base, "queue"), opts, (s) => setQueue(mapSnap(s, true)), onErr("the queue"));
    const u3 = onSnapshot(collection(db, base, "pickups"), opts, (s) => setPickups(mapSnap(s, true)), onErr("pickups"));
    const u4 = onSnapshot(collection(db, base, "changes"), (s) => {
      const list = [...mapSnap<Change>(s).values()];
      list.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
      setChanges(list);
    }, onErr("changes"));
    return () => { u1(); u2(); u3(); u4(); };
  }, [date]);

  const value = useMemo<Data>(() => {
    const fams = families ?? new Map<string, Family>();
    return {
      date,
      rosterReady: families !== null && students !== null,
      families: fams,
      students: students ?? new Map(),
      familyByTag: new Map([...fams.values()].map((f) => [f.tagCode, f])),
      familyByCar: new Map([...fams.values()].map((f) => [f.carNumber, f])),
      day,
      queue: [...queue.values()],
      queueByFamily: queue,
      pickups,
      changes,
      error,
    };
  }, [date, families, students, day, queue, pickups, changes, error]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): Data {
  const d = useContext(DataContext);
  if (!d) throw new Error("useData outside DataProvider");
  return d;
}
