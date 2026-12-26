import type { Pool } from "pg";
import { transaction } from "#server/database.ts";
import { isEqual } from "#server/session.ts";
import type { Settings } from "#server/settings.ts";

const PIN_LOCK = 2;
/**
 * Ten wrong PINs in five minutes, counted for the whole clinic and not per address, because an
 * address is easy to change. At that rate, trying half of all six-digit PINs takes about 170 days.
 */
const MAX_WRONG = 10;

export type PinResult = "right" | "wrong" | "too_many";

export function checkPin(
  pool: Pool,
  pin: string,
  settings: Pick<Settings, "STAFF_PIN" | "SESSION_SECRET">,
): Promise<PinResult> {
  return transaction(pool, async (database) => {
    // One attempt after the other. Otherwise many at once would all see the same low count.
    await database.query("select pg_advisory_xact_lock($1)", [PIN_LOCK]);
    const { rows } = await database.query<{ wrong: number }>(
      `select count(*)::int as wrong from wrong_pins
       where at > clock_timestamp() - interval '5 minutes'`,
    );
    if ((rows[0]?.wrong ?? 0) >= MAX_WRONG) return "too_many";
    if (isEqual(pin, settings.STAFF_PIN, settings)) return "right";
    await database.query("insert into wrong_pins default values");
    return "wrong";
  });
}
