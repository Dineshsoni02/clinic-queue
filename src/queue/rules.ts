import { MINUTE } from "#time.ts";

/**
 * The rules of the queue: an event and the time go in, the new queue comes out, or the reason why
 * the event is not possible. No clock, no database, no network.
 */

export type DoctorId = string;

export type QueueEvent =
  | { type: "added"; number: number; doctor: DoctorId; urgent: boolean }
  | { type: "urgency_changed"; number: number; urgent: boolean }
  | { type: "not_there"; number: number }
  | { type: "put_back"; number: number }
  /** `after` is the patient the sender saw in the room, so that two presses cannot skip anyone. */
  | { type: "next"; doctor: DoctorId; after: number | null }
  | { type: "break_started"; doctor: DoctorId; after: number | null; minutes: number }
  | { type: "break_ended"; doctor: DoctorId };

/** `at` is in milliseconds since 1970, like every time in this project. */
export type TimedEvent = QueueEvent & { at: number };

export type Visit = {
  number: number;
  doctor: DoctorId;
  urgent: boolean;
  status: "waiting" | "called" | "not_there" | "done";
  addedAt: number;
};

/** One doctor's side of the queue. */
export type Line = {
  /** In the order in which they will be called: urgent patients, then the others. */
  waiting: readonly number[];
  current: { number: number; since: number } | null;
  pause: { since: number; minutes: number } | null;
  lastPauseAt: number | null;
  /** How many minutes each called number kept the doctor busy, oldest first. */
  busyMinutes: readonly number[];
};

export type Queue = {
  /** Numbers start at 1 and have no gaps, so number n is at index n - 1. */
  visits: readonly Visit[];
  lines: Readonly<Record<DoctorId, Line>>;
};

export type Refusal =
  | "unknown_number"
  | "number_taken"
  | "changed_meanwhile"
  | "nobody_waiting"
  | "on_break"
  | "not_on_break"
  | "not_waiting"
  | "already_so"
  | "already_in_queue"
  | "not_in_queue";

export type Outcome = { queue: Queue } | { refused: Refusal };

export const emptyQueue: Queue = { visits: [], lines: {} };

const emptyLine: Line = {
  waiting: [],
  current: null,
  pause: null,
  lastPauseAt: null,
  busyMinutes: [],
};

export function lineOf(queue: Queue, doctor: DoctorId): Line {
  return queue.lines[doctor] ?? emptyLine;
}

export function step(queue: Queue, event: TimedEvent): Outcome {
  switch (event.type) {
    case "added": {
      const { number, doctor, urgent, at } = event;
      if (number !== queue.visits.length + 1) return { refused: "number_taken" };
      const visit: Visit = { number, doctor, urgent, status: "waiting", addedAt: at };
      const withVisit = { ...queue, visits: [...queue.visits, visit] };
      return { queue: enterLine(withVisit, visit, urgent ? "urgent" : "last") };
    }

    case "urgency_changed": {
      const visit = queue.visits[event.number - 1];
      if (!visit) return { refused: "unknown_number" };
      if (visit.status !== "waiting") return { refused: "not_waiting" };
      if (visit.urgent === event.urgent) return { refused: "already_so" };
      const changed = changeVisit(leaveLine(queue, visit), visit, { urgent: event.urgent });
      return { queue: enterLine(changed, visit, event.urgent ? "urgent" : "by_number") };
    }

    case "not_there": {
      const visit = queue.visits[event.number - 1];
      if (!visit) return { refused: "unknown_number" };
      if (visit.status === "waiting") {
        return { queue: changeVisit(leaveLine(queue, visit), visit, { status: "not_there" }) };
      }
      if (visit.status === "called") {
        return { queue: freeDoctor(queue, visit.doctor, event.at, "not_there") };
      }
      return { refused: "not_in_queue" };
    }

    case "put_back": {
      const visit = queue.visits[event.number - 1];
      if (!visit) return { refused: "unknown_number" };
      if (visit.status === "waiting" || visit.status === "called") {
        return { refused: "already_in_queue" };
      }
      const changed = changeVisit(queue, visit, { status: "waiting" });
      return { queue: enterLine(changed, visit, visit.urgent ? "urgent" : "after_the_next") };
    }

    case "next": {
      const line = lineOf(queue, event.doctor);
      if (line.pause) return { refused: "on_break" };
      if (currentNumber(line) !== event.after) return { refused: "changed_meanwhile" };
      if (!line.current && line.waiting.length === 0) return { refused: "nobody_waiting" };
      return {
        queue: callFirst(freeDoctor(queue, event.doctor, event.at), event.doctor, event.at),
      };
    }

    case "break_started": {
      const line = lineOf(queue, event.doctor);
      if (line.pause) return { refused: "on_break" };
      if (currentNumber(line) !== event.after) return { refused: "changed_meanwhile" };
      const pause = { since: event.at, minutes: event.minutes };
      const freed = freeDoctor(queue, event.doctor, event.at);
      return { queue: changeLine(freed, event.doctor, { pause, lastPauseAt: event.at }) };
    }

    case "break_ended": {
      if (!lineOf(queue, event.doctor).pause) return { refused: "not_on_break" };
      return { queue: changeLine(queue, event.doctor, { pause: null }) };
    }
  }
}

/** Rebuilds the queue from the events of a day. They were all accepted once, so none may fail. */
export function replay(events: Iterable<TimedEvent>): Queue {
  let queue = emptyQueue;
  for (const event of events) {
    const outcome = step(queue, event);
    if ("refused" in outcome) {
      throw new Error(`Stored event "${event.type}" is not possible: ${outcome.refused}`);
    }
    queue = outcome.queue;
  }
  return queue;
}

function currentNumber(line: Line): number | null {
  return line.current?.number ?? null;
}

function changeVisit(queue: Queue, visit: Visit, changes: Partial<Visit>): Queue {
  return { ...queue, visits: queue.visits.with(visit.number - 1, { ...visit, ...changes }) };
}

function changeLine(queue: Queue, doctor: DoctorId, changes: Partial<Line>): Queue {
  return {
    ...queue,
    lines: { ...queue.lines, [doctor]: { ...lineOf(queue, doctor), ...changes } },
  };
}

function leaveLine(queue: Queue, visit: Visit): Queue {
  const waiting = lineOf(queue, visit.doctor).waiting.filter((number) => number !== visit.number);
  return changeLine(queue, visit.doctor, { waiting });
}

/**
 * - `last`: behind everyone.
 * - `urgent`: before all others, but behind those who became urgent earlier.
 * - `by_number`: where the number belongs, as if the patient had never been moved.
 * - `after_the_next`: the same, but behind the next regular patient. That person has already been
 *   told to come in, and must not lose the turn to someone who was not there.
 */
type Place = "last" | "urgent" | "by_number" | "after_the_next";

function enterLine(queue: Queue, visit: Visit, place: Place): Queue {
  const { waiting } = lineOf(queue, visit.doctor);
  const urgent = waiting.filter((number) => queue.visits[number - 1]?.urgent).length;
  const index = {
    last: waiting.length,
    urgent,
    by_number: indexByNumber(waiting, visit.number, urgent),
    after_the_next: indexByNumber(waiting, visit.number, urgent + 1),
  }[place];
  return changeLine(queue, visit.doctor, { waiting: waiting.toSpliced(index, 0, visit.number) });
}

function indexByNumber(waiting: readonly number[], number: number, from: number): number {
  const index = waiting.findIndex((other, position) => position >= from && other > number);
  return index === -1 ? waiting.length : index;
}

function freeDoctor(
  queue: Queue,
  doctor: DoctorId,
  at: number,
  status: "done" | "not_there" = "done",
): Queue {
  const { current, busyMinutes } = lineOf(queue, doctor);
  const visit = current && queue.visits[current.number - 1];
  if (!visit) return queue;
  const minutes = (at - current.since) / MINUTE;
  return changeLine(changeVisit(queue, visit, { status }), doctor, {
    current: null,
    busyMinutes: [...busyMinutes, minutes],
  });
}

function callFirst(queue: Queue, doctor: DoctorId, at: number): Queue {
  const [first, ...waiting] = lineOf(queue, doctor).waiting;
  const visit = first === undefined ? undefined : queue.visits[first - 1];
  if (!visit) return queue;
  return changeLine(changeVisit(queue, visit, { status: "called" }), doctor, {
    waiting,
    current: { number: visit.number, since: at },
  });
}
