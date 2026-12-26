import {
  announcedReturn,
  expectedTimes,
  type DoctorDay,
  type Range,
} from "#queue/expected-time.ts";
import {
  emptyQueue,
  lineOf,
  step,
  type DoctorId,
  type Line,
  type TimedEvent,
} from "#queue/rules.ts";
import { MINUTE } from "#time.ts";

/** What a patient was told together with the number, and when the call really came. */
export type KeptPromise = {
  ahead: number;
  madeAt: number;
  range: Range;
  /** The usual formula for the same moment, see `usualFormula`. */
  usual: number;
  calledAt: number;
};

/**
 * Plays the events of a day and notes the first promise to each patient. Patients who were never
 * called, or who were marked as not there before the call, have no true time and are left out.
 */
export function promisesOf(
  events: Iterable<TimedEvent>,
  doctors: Readonly<Record<DoctorId, DoctorDay>>,
): KeptPromise[] {
  const kept: KeptPromise[] = [];
  const open = new Map<number, Omit<KeptPromise, "calledAt">>();
  let queue = emptyQueue;

  for (const event of events) {
    const outcome = step(queue, event);
    if ("refused" in outcome) throw new Error(`Impossible event: ${outcome.refused}`);
    queue = outcome.queue;

    if (event.type === "added") {
      const doctor = doctors[event.doctor];
      if (!doctor) continue;
      const line = lineOf(queue, event.doctor);
      const position = line.waiting.indexOf(event.number);
      const range = expectedTimes(line, doctor, event.at)[position];
      if (!range) continue;
      const ahead = position + (line.current ? 1 : 0);
      const usual = usualFormula(line, doctor, event.at, ahead);
      open.set(event.number, { ahead, madeAt: event.at, range, usual });
    } else if (event.type === "next") {
      const called = lineOf(queue, event.doctor).current;
      const promise = called && open.get(called.number);
      if (!promise) continue;
      kept.push({ ...promise, calledAt: event.at });
      open.delete(called.number);
    } else if (event.type === "not_there") {
      open.delete(event.number);
    }
  }
  return kept;
}

/**
 * People ahead times the average of today's visits. To be fair, the formula also knows when the
 * doctor starts, when a break ends and when the next one is planned.
 */
function usualFormula(line: Line, doctor: DoctorDay, now: number, ahead: number): number {
  const visits = line.busyMinutes;
  const average =
    visits.length > 0
      ? visits.reduce((sum, minutes) => sum + minutes, 0) / visits.length
      : doctor.usualMinutes;
  const start = Math.max(now, announcedReturn(line, doctor) ?? now);
  const time = start + ahead * average * MINUTE;
  const plan = doctor.plannedBreak;
  const breakToCome = plan !== null && line.lastPauseAt === null && time >= plan.at;
  return breakToCome ? time + plan.minutes * MINUTE : time;
}
