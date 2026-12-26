import { createRandom, normal, type Random } from "#random.ts";
import type { Line } from "#queue/rules.ts";
import { MINUTE } from "#time.ts";

/**
 * When will each waiting patient be called? The answer is a range that should be right in 8 of 10
 * cases. It comes from playing the rest of the day many times:
 *
 * - The length of each visit is drawn from a bag with the doctor's last visits. A drawn length goes
 *   back into the bag together with a copy, so a future that starts slowly tends to stay slow. The
 *   fewer visits are known, the stronger this is, and the wider the range.
 * - At the start of a doctor's first day, the bag only holds three made-up visits around the usual
 *   length from the clinic file.
 * - In every future the doctor is a little faster or slower than so far.
 */

const FUTURES = 400;
const RECENT_VISITS = 30;
/** Three typical visits, as shares of the usual length. */
const TYPICAL_VISITS = [0.4, 0.9, 1.7];
/** How far the pace moves during a day (sigma of a log-normal factor). */
const PACE_CHANGE = 0.15;
/** Minutes between the time a doctor announced and the first call after it. */
const LATE = [0, 5, 15];

const ROUND_TO = 5 * MINUTE;

/** What is known about a doctor besides today's queue. */
export type DoctorDay = {
  startsAt: number;
  plannedBreak: { at: number; minutes: number } | null;
  usualMinutes: number;
  /** Lengths of the last visits on earlier days, oldest first. */
  earlierMinutes: readonly number[];
};

export type Range = {
  from: number;
  to: number;
  /** Half of the simulated futures are earlier. Not shown, only compared with other methods. */
  middle: number;
};

/** One range for each waiting patient, in the order of the line. */
export function expectedTimes(line: Line, doctor: DoctorDay, now: number): Range[] {
  const typical = TYPICAL_VISITS.map((share) => share * doctor.usualMinutes);
  const recent = [...doctor.earlierMinutes, ...line.busyMinutes].slice(-RECENT_VISITS);
  const known = [...typical, ...recent];
  const minutesUntilFree = untilFree(line, doctor, now, known);
  const breakIn = minutesUntilBreak(line, doctor, now);
  const starts = line.waiting.map(() => new Float64Array(FUTURES));

  for (let future = 0; future < FUTURES; future++) {
    // Always the same futures. So every server process shows the same range, and a new patient at
    // the end of the line does not change the range of anyone else.
    const random = createRandom(future);
    const bag = [...known];
    const pace = Math.exp(PACE_CHANGE * normal(random));
    let minutes = minutesUntilFree(random);
    let breakToCome = breakIn !== null;
    for (const start of starts) {
      if (breakToCome && breakIn !== null && minutes >= breakIn) {
        minutes += (doctor.plannedBreak?.minutes ?? 0) + pick(LATE, random);
        breakToCome = false;
      }
      start[future] = minutes;
      const visit = pick(bag, random);
      bag.push(visit);
      minutes += visit * pace;
    }
  }

  return starts.map((start) => {
    start.sort();
    const after = (share: number) => now + (start[Math.floor(share * FUTURES)] ?? 0) * MINUTE;
    return {
      from: Math.floor(after(0.1) / ROUND_TO) * ROUND_TO,
      to: Math.ceil(after(0.9) / ROUND_TO) * ROUND_TO,
      middle: after(0.5),
    };
  });
}

/** When a patient who went out should be back: ten minutes before the range begins. */
export function comeBackAt(from: number): number {
  return from - 10 * MINUTE;
}

/** Has this doctor called or seen anybody today? */
function hasStarted(line: Line): boolean {
  return line.current !== null || line.busyMinutes.length > 0 || line.lastPauseAt !== null;
}

/** Until when the doctor is away, as announced. Null while the doctor is at work. */
export function announcedReturn(line: Line, doctor: DoctorDay): number | null {
  if (line.pause) return line.pause.since + line.pause.minutes * MINUTE;
  return hasStarted(line) ? null : doctor.startsAt;
}

function untilFree(
  line: Line,
  doctor: DoctorDay,
  now: number,
  known: readonly number[],
): (random: Random) => number {
  if (line.current) {
    const soFar = (now - line.current.since) / MINUTE;
    const longer = known.filter((minutes) => minutes > soFar);
    // Longer than every known visit: then all we can say is that it will take part of one more.
    return longer.length > 0
      ? (random) => pick(longer, random) - soFar
      : (random) => pick(known, random) * random();
  }
  const anyMinute = (random: Random) => 5 * random();
  const announced = announcedReturn(line, doctor);
  if (announced === null) return anyMinute;
  const overdue = (now - announced) / MINUTE;
  const later = LATE.filter((minutes) => minutes >= overdue);
  return later.length > 0 ? (random) => pick(later, random) - overdue : anyMinute;
}

/** A break within the 45 minutes before the plan replaces it. After an hour it is not coming. */
function minutesUntilBreak(line: Line, doctor: DoctorDay, now: number): number | null {
  const plan = doctor.plannedBreak;
  if (!plan) return null;
  const taken = line.lastPauseAt !== null && line.lastPauseAt > plan.at - 45 * MINUTE;
  if (taken || now > plan.at + 60 * MINUTE) return null;
  return (plan.at - now) / MINUTE;
}

function pick(list: readonly number[], random: Random): number {
  return list[Math.floor(random() * list.length)] ?? 0;
}
