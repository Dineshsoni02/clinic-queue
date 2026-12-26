/**
 * Fills today with a synthetic morning that started 100 minutes ago, whatever time it is now.
 *
 *   npm run demo -- --replace
 */
import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { lineOf, replay } from "#queue/rules.ts";
import { createRandom } from "#random.ts";
import { CHANNEL, newLinkKey } from "#server/act.ts";
import { getClinic } from "#server/clinic.ts";
import { createPool, transaction } from "#server/database.ts";
import { readDay } from "#server/day.ts";
import { getSettings } from "#server/settings.ts";
import { MEAN_VISIT, ordinaryWorld, syntheticDay } from "#simulation/clinic-day.ts";
import { MINUTE } from "#time.ts";

const { values } = parseArgs({ options: { replace: { type: "boolean", default: false } } });

/** A morning on which every screen has something to show: a break, an urgent and a missing patient. */
const SEED = 195;
const FIRST_NAMES =
  "Aarav Anika Bilal Chitra Deepa Farhan Gita Harish Ishaan Jaya Kabir Lata Manoj Nisha Omar Priya Ravi Sunita Tara Usha Vikram Yusuf Zoya";
const LAST_NAMES =
  "Bose Das Fernandes Ghosh Iyer Joshi Khan Menon Naidu Patil Reddy Sethi Tiwari Varma";

const clinic = getClinic();
const { DATABASE_URL, STAFF_PIN, PUBLIC_URL = "http://localhost:3200" } = getSettings();
const pool = createPool(DATABASE_URL);

const result = await transaction(pool, async (database) => {
  const { date, now, events: existing } = await readDay(database, clinic.timeZone);
  if (existing.length > 0 && !values.replace) return null;
  await database.query("delete from events where day = $1", [date]);
  await database.query("delete from patients where day = $1", [date]);

  const events = syntheticDay({
    doctors: clinic.doctors.map(({ id, usualMinutes }) => ({
      id,
      usualMinutes,
      pace: usualMinutes / MEAN_VISIT,
      breakAt: 90,
      breakMinutes: 20,
    })),
    opensAt: now - 100 * MINUTE,
    world: ordinaryWorld,
    random: createRandom(SEED),
  }).filter(({ at }) => at <= now);

  for (const event of events) {
    await database.query("insert into events (day, action_id, event) values ($1, $2, $3)", [
      date,
      randomUUID(),
      event,
    ]);
  }
  const queue = replay(events);
  const random = createRandom(SEED);
  const oneOf = (names: string) => {
    const list = names.split(" ");
    return list[Math.floor(random() * list.length)];
  };
  const keys = queue.visits.map(() => newLinkKey());
  for (const [index, key] of keys.entries()) {
    await database.query(
      "insert into patients (day, number, name, link_key) values ($1, $2, $3, $4)",
      [date, index + 1, `${oneOf(FIRST_NAMES)} ${oneOf(LAST_NAMES)}`, key],
    );
  }
  await database.query("select pg_notify($1, '')", [CHANNEL]);
  return { queue, keys };
});
await pool.end();

if (result) {
  const { queue, keys } = result;
  const [doctor] = clinic.doctors;
  const { waiting } = lineOf(queue, doctor?.id ?? "");
  const link = (number: number | undefined) => `${PUBLIC_URL}/p/${keys[(number ?? 1) - 1]}`;
  const count = queue.visits.filter(({ status }) => status === "waiting").length;
  console.log(`A synthetic morning is loaded: ${keys.length} patients, ${count} of them waiting.

Reception            ${PUBLIC_URL}/reception (PIN ${STAFF_PIN})
Doctor               ${PUBLIC_URL}/doctor/${doctor?.id}
Waiting room         ${PUBLIC_URL}/room
Phone of number ${waiting[0]}   ${link(waiting[0])}
Phone of number ${waiting.at(-1)}   ${link(waiting.at(-1))}`);
} else {
  console.error('Today already has patients. "npm run demo -- --replace" deletes them.');
  process.exitCode = 1;
}
