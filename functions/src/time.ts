// School-local dates and times. Cloud Functions run in UTC, so every "today" and
// every "2:00 PM" must be computed in the school's time zone explicitly.

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** "YYYY-MM-DD" for the given instant, as seen in `tz`. */
export function schoolDate(tz: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
}

function offsetMs(instant: Date, tz: string): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(instant).map((x) => [x.type, x.value]),
  );
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** The UTC instant of wall-clock `hhmm` on `date` in `tz` (daylight-saving aware). */
export function zonedInstant(date: string, hhmm: string, tz: string): Date {
  if (!DATE_RE.test(date) || !/^\d{2}:\d{2}$/.test(hhmm)) throw new Error(`Bad date/time: ${date} ${hhmm}`);
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = hhmm.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  // Two passes handle the rare case where the first offset guess lands across a DST switch.
  let t = guess - offsetMs(new Date(guess), tz);
  t = guess - offsetMs(new Date(t), tz);
  return new Date(t);
}
