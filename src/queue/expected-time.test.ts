import { describe, expect, it } from "vitest";
import { expectedTimes, type DoctorDay, type Range } from "#queue/expected-time.ts";
import { lineOf, emptyQueue, type Line } from "#queue/rules.ts";

const MINUTE = 60_000;
const NOW = Date.UTC(2026, 0, 5, 5, 0);

const doctor: DoctorDay = {
  startsAt: NOW - 120 * MINUTE,
  plannedBreak: null,
  usualMinutes: 10,
  earlierMinutes: [],
};
/** A doctor who has been seeing patients for a while and is free at the moment. */
const line: Line = {
  ...lineOf(emptyQueue, "rao"),
  waiting: [5, 6, 7, 8, 9, 10],
  busyMinutes: [10],
};

const minutesFromNow = (range: Range | undefined) => {
  if (!range) throw new Error("No range");
  return {
    from: (range.from - NOW) / MINUTE,
    to: (range.to - NOW) / MINUTE,
    middle: (range.middle - NOW) / MINUTE,
  };
};
const last = (ranges: Range[]) => minutesFromNow(ranges.at(-1));
const width = (ranges: Range[]) => last(ranges).to - last(ranges).from;
const many = (minutes: number) => Array.from({ length: 30 }, () => minutes);

describe("expected times", () => {
  it("gives everyone a range, later for those further behind", () => {
    const ranges = expectedTimes(line, doctor, NOW);
    expect(ranges).toHaveLength(6);
    ranges.forEach((range, index) => {
      expect(range.from).toBeLessThan(range.to);
      expect(range.from).toBeLessThanOrEqual(range.middle);
      expect(range.middle).toBeLessThanOrEqual(range.to);
      expect(range.from).toBeGreaterThanOrEqual(ranges[index - 1]?.from ?? 0);
      expect(range.to).toBeGreaterThanOrEqual(ranges[index - 1]?.to ?? 0);
      expect(range.from % (5 * MINUTE)).toBe(0);
    });
  });

  it("starts from the usual length, and learns from the doctor's own visits", () => {
    const atFirst = last(expectedTimes(line, doctor, NOW)).middle;
    expect(atFirst).toBeGreaterThan(35);
    expect(atFirst).toBeLessThan(65);
    const quick = expectedTimes(line, { ...doctor, earlierMinutes: many(3) }, NOW);
    const slow = expectedTimes(line, { ...doctor, earlierMinutes: many(20) }, NOW);
    expect(last(quick).middle).toBeLessThan(25);
    expect(last(slow).middle).toBeGreaterThan(80);
  });

  it("is less certain while few visits are known", () => {
    const long = { ...line, busyMinutes: [], lastPauseAt: 0, waiting: many(0) };
    // The same three lengths that a first day starts with, but seen ten times each.
    const seen = Array.from({ length: 30 }, (_, i) => [4, 9, 17][i % 3] ?? 0);
    const known = width(expectedTimes(long, { ...doctor, earlierMinutes: seen }, NOW));
    expect(width(expectedTimes(long, doctor, NOW))).toBeGreaterThan(1.3 * known);
  });

  it("counts the time the current patient has already been inside", () => {
    const steady = { ...doctor, earlierMinutes: many(10) };
    const since = (minutes: number): Line => ({
      ...line,
      current: { number: 4, since: NOW - minutes * MINUTE },
    });
    const first = (minutes: number) =>
      minutesFromNow(expectedTimes(since(minutes), steady, NOW)[0]).middle;
    expect(first(1)).toBeCloseTo(9);
    expect(first(8)).toBeCloseTo(2);
    // Longer than any visit before: no crash, no time in the past.
    expect(first(90)).toBeGreaterThanOrEqual(0);
    expect(first(90)).toBeLessThan(15);
  });

  it("waits for the end of a break, also when the doctor is late", () => {
    const pausedFor = (minutes: number): Line => ({
      ...line,
      pause: { since: NOW - minutes * MINUTE, minutes: 20 },
      lastPauseAt: NOW - minutes * MINUTE,
    });
    const first = (minutes: number) =>
      minutesFromNow(expectedTimes(pausedFor(minutes), doctor, NOW)[0]);
    expect(first(0).from).toBe(20);
    expect(first(18).middle).toBeGreaterThan(1);
    expect(first(60).from).toBeGreaterThanOrEqual(0);
    expect(first(60).to).toBeLessThanOrEqual(10);
  });

  it("does not promise anything before the doctor's first hour", () => {
    const early = { ...doctor, startsAt: NOW + 45 * MINUTE };
    const notStarted = { ...line, busyMinutes: [] };
    expect(minutesFromNow(expectedTimes(notStarted, early, NOW)[0]).from).toBe(45);
  });

  it("adds the planned break for those behind it, until it was taken", () => {
    const planned = { ...doctor, plannedBreak: { at: NOW + 20 * MINUTE, minutes: 30 } };
    const without = expectedTimes(line, doctor, NOW);
    const withBreak = expectedTimes(line, planned, NOW);
    const { from, to } = minutesFromNow(without[0]);
    expect(minutesFromNow(withBreak[0])).toMatchObject({ from, to });
    expect(last(withBreak).middle).toBeGreaterThan(last(without).middle + 25);
    const taken = { ...line, lastPauseAt: NOW - 10 * MINUTE };
    expect(last(expectedTimes(taken, planned, NOW)).middle).toBeLessThan(
      last(withBreak).middle - 20,
    );
  });

  it("does not change for those in front when someone joins at the end", () => {
    const planned = { ...doctor, plannedBreak: { at: NOW + 20 * MINUTE, minutes: 30 } };
    const longer = { ...line, waiting: [...line.waiting, 11] };
    expect(expectedTimes(longer, planned, NOW).slice(0, 6)).toEqual(
      expectedTimes(line, planned, NOW),
    );
  });

  it("has nothing to say when nobody waits", () => {
    expect(expectedTimes({ ...line, waiting: [] }, doctor, NOW)).toEqual([]);
  });
});
