import { describe, expect, test } from "vitest";
import { schoolDate, zonedInstant } from "../src/time.js";

const NY = "America/New_York";

describe("school-local time", () => {
  test("2:00 PM cutoff is 19:00 UTC in winter (EST) and 18:00 UTC in summer (EDT)", () => {
    expect(zonedInstant("2026-12-07", "14:00", NY).toISOString()).toBe("2026-12-07T19:00:00.000Z");
    expect(zonedInstant("2026-05-12", "14:00", NY).toISOString()).toBe("2026-05-12T18:00:00.000Z");
  });

  test("cutoff on DST switch days", () => {
    expect(zonedInstant("2026-03-08", "14:00", NY).toISOString()).toBe("2026-03-08T18:00:00.000Z");
    expect(zonedInstant("2026-11-01", "14:00", NY).toISOString()).toBe("2026-11-01T19:00:00.000Z");
  });

  test("'today' follows the school, not UTC: 9 PM in New York is already tomorrow in UTC", () => {
    const ninePmNy = new Date("2026-12-08T02:00:00Z");
    expect(schoolDate(NY, ninePmNy)).toBe("2026-12-07");
  });

  test("rejects malformed input", () => {
    expect(() => zonedInstant("12/07/2026", "14:00", NY)).toThrow();
  });
});
