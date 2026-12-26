import { describe, expect, it } from "vitest";
import { showClock, timeOn } from "#time.ts";

describe("clock times", () => {
  it("finds the moment for a clock time in another zone", () => {
    expect(timeOn("2026-12-26", "09:00", "Asia/Kolkata")).toBe(Date.UTC(2026, 11, 26, 3, 30));
    expect(timeOn("2026-07-01", "09:00", "America/New_York")).toBe(Date.UTC(2026, 6, 1, 13, 0));
  });

  it("is right on the days when the clocks change", () => {
    // Berlin: from 02:00 to 03:00 on 29 March 2026, and from 03:00 back to 02:00 on 25 October.
    expect(timeOn("2026-03-29", "01:30", "Europe/Berlin")).toBe(Date.UTC(2026, 2, 29, 0, 30));
    expect(timeOn("2026-03-29", "09:00", "Europe/Berlin")).toBe(Date.UTC(2026, 2, 29, 7, 0));
    expect(timeOn("2026-10-25", "09:00", "Europe/Berlin")).toBe(Date.UTC(2026, 9, 25, 8, 0));
  });

  it("shows clock times", () => {
    expect(showClock(Date.UTC(2026, 11, 26, 5, 10), "Asia/Kolkata")).toBe("10:40");
    expect(showClock(Date.UTC(2026, 11, 26, 18, 30), "Asia/Kolkata")).toBe("00:00");
  });
});
