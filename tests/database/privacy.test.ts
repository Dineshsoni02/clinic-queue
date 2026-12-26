import { afterAll, beforeEach, expect, it } from "vitest";
import { createPool } from "#server/database.ts";
import { createDayLoader } from "#server/day.ts";
import { deletePastPatients } from "#server/housekeeping.ts";
import { checkPin } from "#server/pin.ts";
import { patientView } from "#server/views.ts";
import { TEST_DATABASE_URL, add, clear, clinic, send, storeDay } from "./helpers.ts";

const pool = createPool(TEST_DATABASE_URL);
const settings = { STAFF_PIN: "271828", SESSION_SECRET: "x".repeat(32) };

beforeEach(() => clear(pool));
afterAll(() => pool.end());

it("deletes the names and links of past days, and only those", async () => {
  await storeDay(pool, 1, [{ type: "added", number: 1, doctor: "rao", urgent: false }]);
  await pool.query(
    `insert into patients (day, number, name, link_key)
     values ((clock_timestamp() at time zone $1)::date - 1, 1, 'Asha Verma', 'old-link')`,
    [clinic.timeZone],
  );
  await send(pool, add("Ravi Nair"));

  // Before the clean-up runs, yesterday's link already shows nothing.
  const day = await createDayLoader(pool, clinic)();
  expect(patientView(day, clinic, "old-link")).toBeNull();

  expect(await deletePastPatients(pool, clinic)).toBe(1);
  const { rows } = await pool.query("select name from patients");
  expect(rows).toEqual([{ name: "Ravi Nair" }]);
  expect((await pool.query("select from events")).rowCount).toBe(2);
});

it("accepts the PIN, and stops guessing after ten wrong ones", async () => {
  expect(await checkPin(pool, "271828", settings)).toBe("right");
  const guesses = Array.from({ length: 30 }, (_, i) => String(100_000 + i));
  const results = await Promise.all(guesses.map((pin) => checkPin(pool, pin, settings)));
  expect(results.filter((result) => result === "wrong")).toHaveLength(10);
  expect(results.filter((result) => result === "too_many")).toHaveLength(20);
  expect(await checkPin(pool, "271828", settings)).toBe("too_many");

  await pool.query("update wrong_pins set at = at - interval '6 minutes'");
  expect(await checkPin(pool, "271828", settings)).toBe("right");
});
