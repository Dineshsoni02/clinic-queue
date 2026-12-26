/**
 * How honest is the expected time? Plays synthetic clinic days and compares the first promise to
 * each patient with the time of the call. Prints the tables of the README.
 *
 *   npm run measure -- --clinics 300 --first-seed 1000000
 */
import { parseArgs } from "node:util";
import { comeBackAt, expectedTimes } from "#queue/expected-time.ts";
import { emptyQueue, lineOf, replay } from "#queue/rules.ts";
import { createRandom } from "#random.ts";
import { MINUTE } from "#time.ts";
import {
  knownAbout,
  ordinaryWorld,
  roughWorld,
  syntheticDay,
  syntheticDoctor,
  visitLength,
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

  console.log(`
Patients who leave at once and come back 10 minutes before ...
- the range begins: ${steppingOut(all, (p) => p.range.from)}
- the time of the usual formula: ${steppingOut(all, (p) => p.usual)}`);
}

function steppingOut(list: Promises, promised: (promise: KeptPromise) => number): string {
  const back = (p: KeptPromise) => Math.max(p.madeAt, comeBackAt(promised(p)));
  const missed = percent(list, (p) => p.calledAt < back(p));
  const outside = mean(list, (p) => Math.min(back(p), p.calledAt) - p.madeAt);
  const waiting = mean(list, (p) => p.calledAt - p.madeAt);
  return `${missed} miss their call, ${((100 * outside) / waiting).toFixed(0)} % of the waiting time is spent elsewhere`;
}

/** Mean and standard deviation of the synthetic visits, which the estimator does not know. */
function describeVisits(): string {
  const random = createRandom(firstSeed);
  const lengths = Array.from({ length: 4_000_000 }, () => visitLength(random));
  const average = lengths.reduce((sum, length) => sum + length, 0) / lengths.length;
  const squares = lengths.reduce((sum, length) => sum + (length - average) ** 2, 0);
  const deviation = Math.sqrt(squares / lengths.length);
  return `mean ${average.toFixed(2)} minutes, standard deviation ${deviation.toFixed(2)}`;
}

console.log(`${clinics} synthetic clinics with 3 doctors, ${DAYS} days each`);
console.log(`Visits of an average doctor: ${describeVisits()}`);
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
