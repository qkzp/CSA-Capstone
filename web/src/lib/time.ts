import { useEffect, useState } from "react";

export const SCHOOL_TZ = "America/New_York";

/** "YYYY-MM-DD" in the school's time zone, whatever the device's zone is. */
export function schoolDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: SCHOOL_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function clockTime(d: Date | null | undefined): string {
  if (!d) return "";
  return new Intl.DateTimeFormat("en-US", { timeZone: SCHOOL_TZ, hour: "numeric", minute: "2-digit" }).format(d);
}

/** Re-renders every `ms` so countdowns and "today" stay current. */
export function useNow(ms = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}
