import { expect, test } from "vitest";
import type { DoctorDay } from "#queue/expected-time.ts";
import type { TimedEvent } from "#queue/rules.ts";
import { promisesOf } from "#simulation/promises.ts";
import { MINUTE } from "#time.ts";

const doctor: DoctorDay = {
  startsAt: 0,
  plannedBreak: { at: 60 * MINUTE, minutes: 20 },
  usualMinutes: 10,
  earlierMinutes: [],
};

const added = (minute: number, number: number): TimedEvent => ({
  type: "added",
  at: minute * MINUTE,
  number,
  doctor: "a",
  urgent: false,
});
const next = (minute: number, after: number | null): TimedEvent => ({
  type: "next",
  at: minute * MINUTE,
  doctor: "a",
  after,
});

const inMinutes = (events: TimedEvent[]) =>
  promisesOf(events, { a: doctor }).map(({ ahead, madeAt, usual, calledAt }) => ({
    ahead,
    madeAt: madeAt / MINUTE,
    usual: usual / MINUTE,
    calledAt: calledAt / MINUTE,
  }));

test("compares the first promise with the time of the call", () => {
  const events = [added(-10, 1), added(-5, 2), next(0, null), next(8, 1), added(9, 3), next(20, 2)];
  expect(inMinutes(events)).toEqual([
    // Nobody has been seen yet, so the usual formula takes the start and the usual length.
    { ahead: 0, madeAt: -10, usual: 0, calledAt: 0 },
    { ahead: 1, madeAt: -5, usual: 10, calledAt: 8 },
    // Number 2 is with the doctor, and the only visit so far took 8 minutes.
    { ahead: 1, madeAt: 9, usual: 17, calledAt: 20 },
  ]);
});

test("the usual formula knows the planned break", () => {
  const events = [added(0, 1), next(0, null), added(55, 2), next(85, 1)];
  expect(inMinutes(events).at(-1)).toEqual({ ahead: 1, madeAt: 55, usual: 85, calledAt: 85 });
});

test("patients who were not there before their call have no true time, even if they come back", () => {
  const left: TimedEvent = { type: "not_there", at: 5 * MINUTE, number: 2 };
  const back: TimedEvent = { type: "put_back", at: 6 * MINUTE, number: 2 };
  const morning = [added(0, 1), next(0, null), added(1, 2), added(2, 3), left, back];
  const events = [...morning, next(9, 1), next(15, 3)];
  expect(inMinutes(events).map(({ calledAt }) => calledAt)).toEqual([0, 9]);
});
