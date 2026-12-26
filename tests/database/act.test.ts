import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, it } from "vitest";
import type { TimedEvent } from "#queue/rules.ts";
import { lineOf } from "#queue/rules.ts";
import { createPool } from "#server/database.ts";
import { createDayLoader } from "#server/day.ts";
import { TEST_DATABASE_URL, add, clear, clinic, next, send, storeDay } from "./helpers.ts";

const pool = createPool(TEST_DATABASE_URL);
const loadDay = createDayLoader(pool, clinic);

beforeEach(() => clear(pool));
afterAll(() => pool.end());

it("gives everyone a number of their own when two receptionists add patients at once", async () => {
  const names = Array.from({ length: 20 }, (_, index) => `Patient ${index}`);
  const results = await Promise.all(
    names.map((name, index) => send(pool, add(name, index % 2 ? "rao" : "iqbal"))),
  );
  const numbers = results.map((result) => (result.ok ? result.number : null));
  expect(numbers.toSorted((a, b) => Number(a) - Number(b))).toEqual(names.map((_, i) => i + 1));

  const day = await loadDay();
  names.forEach((name, index) => {
    expect(day.patients.get(Number(numbers[index]))?.name).toBe(name);
  });
  expect(new Set(day.numbersByKey.keys()).size).toBe(20);
});

it("counts the same action once, even if it arrives five times at the same moment", async () => {
  const id = randomUUID();
  const results = await Promise.all(Array.from({ length: 5 }, () => send(pool, add("Asha"), id)));
  const [first] = results;
  expect(first).toMatchObject({ ok: true, number: 1 });
  for (const result of results) expect(result).toEqual(first);
  expect((await loadDay()).queue.visits).toHaveLength(1);
});

it("refuses an id that was used for another action", async () => {
  const id = randomUUID();
  await send(pool, add("Asha"), id);
  expect(await send(pool, next(null), id)).toEqual({ ok: false, refused: "id_used_before" });
});

it("calls one patient when two people press next at the same moment", async () => {
  for (const name of ["Asha", "Ravi", "Meena"]) await send(pool, add(name));
  await send(pool, next(null));
  const results = await Promise.all([send(pool, next(1)), send(pool, next(1))]);
  expect(results).toContainEqual({ ok: false, refused: "changed_meanwhile" });
  const line = lineOf((await loadDay()).queue, "rao");
  expect(line.current?.number).toBe(2);
  expect(line.waiting).toEqual([3]);
});

it("changes nothing when an action is refused", async () => {
  await send(pool, add("Asha"));
  const { version } = await loadDay();
  expect(await send(pool, { type: "put_back", number: 1 })).toEqual({
    ok: false,
    refused: "already_in_queue",
  });
  expect(await send(pool, add("Ravi", "nobody"))).toEqual({
    ok: false,
    refused: "unknown_doctor",
  });
  expect((await loadDay()).version).toBe(version);
});

it("stores no name in the events, and their times in order", async () => {
  await Promise.all(["Asha Verma", "Ravi Nair"].map((name) => send(pool, add(name))));
  await send(pool, next(null));
  const { rows } = await pool.query<{ event: TimedEvent }>("select event from events order by id");
  expect(JSON.stringify(rows)).not.toMatch(/Asha|Verma|Ravi|Nair/);
  const times = rows.map(({ event }) => event.at);
  expect(times).toEqual(times.toSorted((a, b) => a - b));
});

it("starts the day with what the days before have shown about a doctor", async () => {
  const minute = 60_000;
  const slowDay = Array.from({ length: 31 }, (_, index) => [
    { type: "added", number: index + 1, doctor: "rao", urgent: false, at: index * 30 * minute },
    { type: "next", doctor: "rao", after: index || null, at: index * 30 * minute },
  ]).flat() as TimedEvent[];
  await storeDay(pool, 2, slowDay);
  for (const doctor of ["rao", "iqbal"]) {
    for (const name of ["Asha", "Ravi", "Meena", "Kiran"]) await send(pool, add(name, doctor));
  }
  const day = await createDayLoader(pool, clinic)();
  const wait = (number: number) => ((day.expected.get(number)?.middle ?? 0) - day.now) / minute;
  // Three visits ahead: 30 minutes each for Dr. Rao, the usual 10 from the clinic file for the other.
  expect(wait(4)).toBeGreaterThan(75);
  expect(wait(8)).toBeLessThan(45);
});
