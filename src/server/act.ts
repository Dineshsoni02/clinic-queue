import { randomBytes } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { Pool } from "pg";
import { z } from "zod";
import { replay, step, type QueueEvent, type Refusal, type TimedEvent } from "#queue/rules.ts";
import type { Clinic } from "#server/clinic.ts";
import { transaction, type Database } from "#server/database.ts";
import { readDay } from "#server/day.ts";

/** The channel on which every server process hears that the queue has changed. */
export const CHANNEL = "clinic_queue";

/** Any constant will do, as long as nothing else in this database uses it for a lock. */
const QUEUE_LOCK = 1;

const number = z.int().positive();
const doctor = z.string().min(1);
const after = number.nullable();

/** What a screen can ask for: the events of the rules, but with a name instead of a number. */
const commandSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("added"),
    doctor,
    urgent: z.boolean(),
    name: z.string().trim().min(1).max(60),
  }),
  z.object({ type: z.literal("urgency_changed"), number, urgent: z.boolean() }),
  z.object({ type: z.literal("not_there"), number }),
  z.object({ type: z.literal("put_back"), number }),
  z.object({ type: z.literal("next"), doctor, after }),
  z.object({
    type: z.literal("break_started"),
    doctor,
    after,
    minutes: z.int().min(5).max(240),
  }),
  z.object({ type: z.literal("break_ended"), doctor }),
]);

export const actionSchema = z.object({
  /** Chosen by the screen for each press of a button. Sending it again changes nothing. */
  id: z.uuid(),
  command: commandSchema,
});

export type Command = z.infer<typeof commandSchema>;
export type Action = z.infer<typeof actionSchema>;

export type ActResult =
  | { ok: true; version: number; number: number | null }
  | { ok: false; refused: Refusal | "unknown_doctor" | "id_used_before" };

export async function act(pool: Pool, clinic: Clinic, { id, command }: Action): Promise<ActResult> {
  if ("doctor" in command && !clinic.doctors.some((known) => known.id === command.doctor)) {
    return { ok: false, refused: "unknown_doctor" };
  }

  return transaction(pool, async (database) => {
    // One action at a time, in all server processes. The next one sees what this one has done.
    await database.query("select pg_advisory_xact_lock($1)", [QUEUE_LOCK]);

    const stored = await findAction(database, id);
    if (stored) {
      const number = "number" in stored.event ? stored.event.number : 0;
      if (!isDeepStrictEqual(stored.event, toEvent(command, stored.event.at, number))) {
        return { ok: false, refused: "id_used_before" };
      }
      return accepted(stored.version, stored.event);
    }

    const { date, now, events } = await readDay(database, clinic.timeZone);
    const queue = replay(events);
    // The clock of a computer can be set back, the time in the log cannot.
    const at = Math.max(now, events.at(-1)?.at ?? 0);
    const event = toEvent(command, at, queue.visits.length + 1);
    const outcome = step(queue, event);
    if ("refused" in outcome) return { ok: false, refused: outcome.refused };

    const { rows } = await database.query<{ version: number }>(
      `insert into events (day, action_id, event) values ($1, $2, $3)
       returning id::float8 as version`,
      [date, id, event],
    );
    if (command.type === "added" && event.type === "added") {
      await database.query(
        "insert into patients (day, number, name, link_key) values ($1, $2, $3, $4)",
        [date, event.number, command.name, newLinkKey()],
      );
    }
    // Delivered when the transaction commits, and not at all if it fails.
    await database.query("select pg_notify($1, '')", [CHANNEL]);
    return accepted(rows[0]?.version ?? 0, event);
  });
}

/** 128 random bits: nobody can guess the link of another patient. */
export function newLinkKey(): string {
  return randomBytes(16).toString("base64url");
}

async function findAction(
  database: Database,
  id: string,
): Promise<{ version: number; event: TimedEvent } | undefined> {
  const { rows } = await database.query<{ version: number; event: TimedEvent }>(
    "select id::float8 as version, event from events where action_id = $1",
    [id],
  );
  return rows[0];
}

/** The event never contains the name, because events are kept and names are not. */
function toEvent(command: Command, at: number, number: number): TimedEvent {
  if (command.type !== "added") return { ...command, at };
  return { type: "added", number, doctor: command.doctor, urgent: command.urgent, at };
}

function accepted(version: number, event: QueueEvent): ActResult {
  return { ok: true, version, number: event.type === "added" ? event.number : null };
}
