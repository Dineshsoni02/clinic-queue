import type { DoctorDay } from "#queue/expected-time.ts";
import {
  emptyQueue,
  lineOf,
  step,
  type DoctorId,
  type Queue,
  type QueueEvent,
  type TimedEvent,
} from "#queue/rules.ts";
import { normal, type Random } from "#random.ts";
import { MINUTE } from "#time.ts";

/**
 * Synthetic clinic days, played through the real rules.
 *
 * Visits: 35 % are short (mean 5 minutes) and 65 % normal (mean 11), both gamma distributed with
 * shape 6. In addition, 2 % take 10 to 25 minutes longer. That gives a mean of 9.25 minutes and a
 * standard deviation of 5.4. Two studies of English practices found 10.4 and 4.8 minutes (videos,
 * https://doi.org/10.3399/bjgp16X687733) and 11.0 and 7.8 minutes (records,
 * https://doi.org/10.3399/bjgp20X714029).
 */
const SHORT_VISITS = { share: 0.35, mean: 5 };
const NORMAL_VISITS = { mean: 11 };
const DIFFICULT_VISITS = { share: 0.02, extra: [10, 25] } as const;
/** Of an average doctor, in minutes. */
export const MEAN_VISIT = 0.35 * 5 + 0.65 * 11 + 0.02 * 17.5;

/** What makes days irregular. Sigmas belong to log-normal factors, the rest are shares. */
export type World = {
  /** How much the doctor's pace differs from day to day (sigma). */
  dayPace: number;
  /** How much the pace changes between morning and evening, at most. */
  drift: number;
  urgent: number;
  notThereWhenCalled: number;
  leavesEarly: number;
  /** Days with a second break that nobody planned. */
  unplannedBreak: number;
};

export const ordinaryWorld: World = {
  dayPace: 0.12,
  drift: 0.15,
  urgent: 0.04,
  notThereWhenCalled: 0.07,
  leavesEarly: 0.03,
  unplannedBreak: 0.25,
};

export const roughWorld: World = {
  dayPace: 0.25,
  drift: 0.3,
  urgent: 0.1,
  notThereWhenCalled: 0.15,
  leavesEarly: 0.06,
  unplannedBreak: 0.75,
};

export type SyntheticDoctor = {
  id: DoctorId;
  /** The truth, which only the simulation knows: 1 is an average doctor, 2 takes twice as long. */
  pace: number;
  /** What the clinic file says. The usual length is a guess (log-normal error, sigma 0.25). */
  usualMinutes: number;
  /** Minutes after the opening time. */
  breakAt: number;
  breakMinutes: number;
};

export function syntheticDoctor(id: DoctorId, random: Random): SyntheticDoctor {
  const pace = Math.exp(0.35 * normal(random));
  const guess = MEAN_VISIT * pace * Math.exp(0.25 * normal(random));
  return {
    id,
    pace,
    usualMinutes: Math.max(2, Math.round(guess)),
    breakAt: oneOf([90, 120, 150], random),
    breakMinutes: oneOf([15, 20, 30], random),
  };
}

/** What the estimator may know about a synthetic doctor. */
export function knownAbout(
  doctor: SyntheticDoctor,
  opensAt: number,
  earlierMinutes: readonly number[],
): DoctorDay {
  return {
    startsAt: opensAt,
    plannedBreak: { at: opensAt + doctor.breakAt * MINUTE, minutes: doctor.breakMinutes },
    usualMinutes: doctor.usualMinutes,
    earlierMinutes,
  };
}

const OPEN_MINUTES = 240;

type Day = { doctors: readonly SyntheticDoctor[]; opensAt: number; world: World; random: Random };

export function syntheticDay({ doctors, opensAt, world, random }: Day): TimedEvent[] {
  const agenda = new Agenda();
  const events: TimedEvent[] = [];
  let queue: Queue = emptyQueue;

  function happen(at: number, event: QueueEvent): void {
    const outcome = step(queue, { ...event, at });
    if ("refused" in outcome) throw new Error(`Impossible event: ${outcome.refused}`);
    queue = outcome.queue;
    events.push({ ...event, at });
  }

  for (const doctor of doctors) {
    const line = () => lineOf(queue, doctor.id);
    const visitMinutes = createVisits(doctor, opensAt, world, random);
    const breaks = [
      { from: doctor.breakAt + between(-10, 20, random), minutes: doctor.breakMinutes },
    ];
    if (random() < world.unplannedBreak) {
      breaks.push({ from: between(0, OPEN_MINUTES, random), minutes: 10 });
    }
    let atWork = false;

    const isFree = () => atWork && !line().current && !line().pause;

    const wakeUp = (at: number) => {
      if (!isFree()) return;
      agenda.plan(at + 0.5 * MINUTE, (later) => {
        if (isFree()) goOn(later);
      });
    };

    const arrive = (at: number) => {
      const number = queue.visits.length + 1;
      const urgent = random() < world.urgent;
      happen(at, { type: "added", number, doctor: doctor.id, urgent });
      if (random() < world.leavesEarly) {
        agenda.plan(at + between(5, 40, random) * MINUTE, (later) => {
          if (queue.visits[number - 1]?.status === "waiting") {
            happen(later, { type: "not_there", number });
          }
        });
      }
      wakeUp(at);
    };

    /** The doctor has finished with someone, and takes a break or calls the next patient. */
    const goOn = (at: number) => {
      const after = line().current?.number ?? null;
      const due = breaks.findIndex(({ from }) => at >= opensAt + from * MINUTE);
      const [pause] = due === -1 ? [] : breaks.splice(due, 1);
      if (pause) {
        const { minutes } = pause;
        happen(at, { type: "break_started", doctor: doctor.id, after, minutes });
        agenda.plan(at + minutes * between(0.9, 1.5, random) * MINUTE, (later) => {
          happen(later, { type: "break_ended", doctor: doctor.id });
          goOn(later);
        });
        return;
      }
      if (after === null && line().waiting.length === 0) return;
      happen(at, { type: "next", doctor: doctor.id, after });
      const called = line().current;
      if (!called) return;
      if (random() < world.notThereWhenCalled) missTheCall(at, called.number);
      else agenda.plan(at + visitMinutes(at) * MINUTE, goOn);
    };

    const missTheCall = (at: number, number: number) => {
      const noticed = at + between(1, 3, random) * MINUTE;
      agenda.plan(noticed, (later) => {
        happen(later, { type: "not_there", number });
        goOn(later);
      });
      if (random() < 0.6) {
        agenda.plan(noticed + between(5, 30, random) * MINUTE, (later) => {
          happen(later, { type: "put_back", number });
          wakeUp(later);
        });
      }
    };

    planArrivals(agenda, arrive, opensAt, MEAN_VISIT * doctor.pace, random);
    agenda.plan(opensAt + Math.max(0, 6 + 8 * normal(random)) * MINUTE, (at) => {
      atWork = true;
      goOn(at);
    });
  }

  agenda.play();
  return events;
}

/** Five people on average wait at the door. Then patients come at 90 % of what the doctor can do. */
function planArrivals(
  agenda: Agenda,
  arrive: (at: number) => void,
  opensAt: number,
  visitMinutes: number,
  random: Random,
): void {
  const gap = () => -Math.log(1 - random());
  for (let early = gap(); early < 5; early += gap()) {
    agenda.plan(opensAt - (early / 5) * 30 * MINUTE, arrive);
  }
  const minutesBetween = visitMinutes / 0.9;
  for (let at = gap() * minutesBetween; at < OPEN_MINUTES; at += gap() * minutesBetween) {
    agenda.plan(opensAt + at * MINUTE, arrive);
  }
}

function createVisits(
  doctor: SyntheticDoctor,
  opensAt: number,
  world: World,
  random: Random,
): (at: number) => number {
  const pace = doctor.pace * Math.exp(world.dayPace * normal(random));
  const drift = between(-world.drift, world.drift, random);
  return (at) => {
    const progress = Math.min(1, (at - opensAt) / (OPEN_MINUTES * MINUTE));
    return visitLength(random) * pace * (1 + drift * (2 * progress - 1));
  };
}

/** Minutes that an average doctor needs for one visit on an average day. */
export function visitLength(random: Random): number {
  const { mean } = random() < SHORT_VISITS.share ? SHORT_VISITS : NORMAL_VISITS;
  const extra = random() < DIFFICULT_VISITS.share ? between(...DIFFICULT_VISITS.extra, random) : 0;
  return gamma6(mean, random) + extra;
}

/** Runs things in the order of their time, also those which are planned while it runs. */
class Agenda {
  readonly #items: { at: number; run: (at: number) => void }[] = [];

  plan(at: number, run: (at: number) => void): void {
    const index = this.#items.findLastIndex((item) => item.at <= at) + 1;
    this.#items.splice(index, 0, { at, run });
  }

  play(): void {
    for (let item = this.#items.shift(); item; item = this.#items.shift()) item.run(item.at);
  }
}

/** Gamma distribution with shape 6: the sum of six exponential waiting times. */
function gamma6(mean: number, random: Random): number {
  let sum = 0;
  for (let i = 0; i < 6; i++) sum -= Math.log(1 - random());
  return (sum * mean) / 6;
}

function between(low: number, high: number, random: Random): number {
  return low + (high - low) * random();
}

function oneOf(list: readonly [number, ...number[]], random: Random): number {
  return list[Math.floor(random() * list.length)] ?? list[0];
}
