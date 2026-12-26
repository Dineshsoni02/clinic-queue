import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { QueueEvent } from "#queue/rules.ts";
import { act, type ActResult, type Command } from "#server/act.ts";
import type { Clinic } from "#server/clinic.ts";

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://clinic:clinic@127.0.0.1:55320/clinic_queue_test";

export const clinic: Clinic = {
  name: "Test clinic",
  timeZone: "Asia/Kolkata",
  doctors: [
    // Starts at midnight, so that the tests do not depend on the time of day.
    { id: "rao", name: "Dr. Rao", room: "1", startsAt: "00:00", break: null, usualMinutes: 10 },
    { id: "iqbal", name: "Dr. Iqbal", room: "2", startsAt: "00:00", break: null, usualMinutes: 10 },
  ],
};

export async function clear(pool: Pool): Promise<void> {
  await pool.query("truncate events, patients, wrong_pins");
}

export function send(pool: Pool, command: Command, id: string = randomUUID()): Promise<ActResult> {
  return act(pool, clinic, { id, command });
}

export const add = (name: string, doctor = "rao"): Command => ({
  type: "added",
  doctor,
  name,
  urgent: false,
});

export const next = (after: number | null): Command => ({ type: "next", doctor: "rao", after });

/** Writes events of another day directly, `days` before today. */
export async function storeDay(pool: Pool, days: number, events: QueueEvent[]): Promise<void> {
  for (const event of events) {
    await pool.query(
      `insert into events (day, action_id, event)
       values ((clock_timestamp() at time zone $1)::date - $2::int, $3, $4)`,
      [clinic.timeZone, days, randomUUID(), event],
    );
  }
}
