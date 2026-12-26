/**
 * How honest is the expected time? Plays synthetic clinic days and compares the first promise to
 * each patient with the time of the call. Prints the tables of the README.
 *
 *   npm run measure -- --clinics 300 --first-seed 1000000
 */
import { parseArgs } from "node:util";
import { expectedTimes } from "#queue/expected-time.ts";
import { emptyQueue, lineOf, replay } from "#queue/rules.ts";
import { createRandom } from "#random.ts";
import {
  knownAbout,
  ordinaryWorld,
  roughWorld,
  syntheticDay,
  syntheticDoctor,
  type World,
} from "#simulation/clinic-day.ts";
import { promisesOf, type KeptPromise } from "#simulation/promises.ts";

const { values } = parseArgs({
  options: {
    clinics: { type: "string", default: "300" },
    // The settings of the estimator were chosen while looking at clinics with other seeds.
    "first-seed": { type: "string", default: "1000000" },
  },
});
const clinics = Number(values.clinics);
const firstSeed = Number(values["first-seed"]);
const DAYS = 5;
const MINUTE = 60_000;
/** A patient who went out comes back this long before the range begins. */
const MARGIN = 10 * MINUTE;

type Promises = KeptPromise[];

function simulate(world: World): { firstDay: Promises; laterDays: Promises } {
  const firstDay: Promises = [];
  const laterDays: Promises = [];
  for (let clinic = 0; clinic < clinics; clinic++) {
    const random = createRandom(firstSeed + clinic);
    const doctors = ["a", "b", "c"].map((id) => syntheticDoctor(id, random));
    const earlier: Record<string, readonly number[]> = {};
    for (let day = 0; day < DAYS; day++) {
      const events = syntheticDay({ doctors, opensAt: 0, world, random });
      const known = Object.fromEntries(
        doctors.map((doctor) => [doctor.id, knownAbout(doctor, 0, earlier[doctor.id] ?? [])]),
      );
      for (const promise of promisesOf(events, known)) {
        (day === 0 ? firstDay : laterDays).push(promise);
      }
      const queue = replay(events);
      for (const { id } of doctors) {
        earlier[id] = [...(earlier[id] ?? []), ...lineOf(queue, id).busyMinutes];
      }
    }
  }
  return { firstDay, laterDays };
}

const mean = (list: Promises, value: (promise: KeptPromise) => number) =>
  list.reduce((sum, promise) => sum + value(promise), 0) / list.length;
const percent = (list: Promises, holds: (promise: KeptPromise) => boolean) =>
  `${(100 * mean(list, (promise) => Number(holds(promise)))).toFixed(1)} %`;
const minutes = (list: Promises, value: (promise: KeptPromise) => number) =>
  (mean(list, value) / MINUTE).toFixed(1);

function row(name: string, list: Promises): string {
  const cells = [
    name,
    list.length.toLocaleString("en"),
    minutes(list, (p) => p.calledAt - p.madeAt),
    percent(list, (p) => p.calledAt >= p.range.from && p.calledAt <= p.range.to),
    percent(list, (p) => p.calledAt < p.range.from),
    minutes(list, (p) => p.range.to - p.range.from),
    minutes(list, (p) => Math.abs(p.calledAt - p.range.middle)),
    minutes(list, (p) => Math.abs(p.calledAt - p.usual)),
  ];
  return `| ${cells.join(" | ")} |`;
}

function report(title: string, { firstDay, laterDays }: ReturnType<typeof simulate>): void {
  const all = [...firstDay, ...laterDays];
  const ahead = (low: number, high: number) =>
    all.filter((promise) => promise.ahead >= low && promise.ahead <= high);
  console.log(`\n${title}\n`);
  console.log(
    "| Patients | Number | Wait (min) | In the range | Called earlier | Width (min) | Error, middle of the range (min) | Error, usual formula (min) |",
  );
  console.log("| --- | --: | --: | --: | --: | --: | --: | --: |");
  console.log(row("All", all));
  console.log(row("First day of a doctor", firstDay));
  console.log(row("0 or 1 person ahead", ahead(0, 1)));
  console.log(row("2 to 5 ahead", ahead(2, 5)));
  console.log(row("6 to 10 ahead", ahead(6, 10)));
  console.log(row("More than 10 ahead", ahead(11, Infinity)));

  const away = (time: number, promise: KeptPromise) => Math.max(0, time - MARGIN - promise.madeAt);
  const waiting = mean(all, (p) => p.calledAt - p.madeAt);
  const missed = (time: (promise: KeptPromise) => number) =>
    percent(all, (p) => away(time(p), p) > 0 && p.calledAt < time(p) - MARGIN);
  const free = (time: (promise: KeptPromise) => number) =>
    `${((100 * mean(all, (p) => Math.min(away(time(p), p), p.calledAt - p.madeAt))) / waiting).toFixed(0)} %`;
  console.log(`
Coming back 10 minutes before the range begins: ${missed((p) => p.range.from)} miss their call, ${free((p) => p.range.from)} of the waiting time is spent elsewhere.
Coming back 10 minutes before the usual formula: ${missed((p) => p.usual)} miss their call, ${free((p) => p.usual)} of the waiting time is spent elsewhere.`);
}

console.log(`${clinics} synthetic clinics with 3 doctors, ${DAYS} days each`);
report("Ordinary days", simulate(ordinaryWorld));
report("Rough days", simulate(roughWorld));

const longLine = {
  ...lineOf(emptyQueue, "a"),
  waiting: Array.from({ length: 30 }, (_, i) => i + 1),
};
const doctor = knownAbout(syntheticDoctor("a", createRandom(1)), 0, []);
const started = performance.now();
for (let i = 0; i < 100; i++) expectedTimes(longLine, doctor, i * MINUTE);
console.log(
  `\nOne estimate for 30 waiting patients: ${((performance.now() - started) / 100).toFixed(1)} ms`,
);
