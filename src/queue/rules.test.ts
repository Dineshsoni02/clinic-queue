import { describe, expect, it } from "vitest";
import {
  emptyQueue,
  lineOf,
  replay,
  step,
  type Queue,
  type QueueEvent,
  type TimedEvent,
} from "#queue/rules.ts";
import { createRandom } from "#random.ts";

const MINUTE = 60_000;

/** Plays events one minute apart, for one doctor called "rao". */
function play(...events: QueueEvent[]): Queue {
  return replay(events.map((event, index) => ({ ...event, at: index * MINUTE })));
}

function refusal(queue: Queue, event: QueueEvent): string | null {
  const outcome = step(queue, { ...event, at: 1000 * MINUTE });
  return "refused" in outcome ? outcome.refused : null;
}

const add = (number: number, urgent = false): QueueEvent => ({
  type: "added",
  number,
  doctor: "rao",
  urgent,
});
const next = (after: number | null): QueueEvent => ({ type: "next", doctor: "rao", after });
const urgent = (number: number, on = true): QueueEvent => ({
  type: "urgency_changed",
  number,
  urgent: on,
});
const notThere = (number: number): QueueEvent => ({ type: "not_there", number });
const putBack = (number: number): QueueEvent => ({ type: "put_back", number });

const waiting = (queue: Queue) => lineOf(queue, "rao").waiting;
const current = (queue: Queue) => lineOf(queue, "rao").current?.number ?? null;

describe("order of the line", () => {
  it("calls patients in the order in which they came", () => {
    const queue = play(add(1), add(2), add(3), next(null), next(1));
    expect(current(queue)).toBe(2);
    expect(waiting(queue)).toEqual([3]);
    expect(queue.visits.map((visit) => visit.status)).toEqual(["done", "called", "waiting"]);
  });

  it("uses one series of numbers for all doctors", () => {
    const queue = play(add(1), { type: "added", number: 2, doctor: "iqbal", urgent: false });
    expect(waiting(queue)).toEqual([1]);
    expect(lineOf(queue, "iqbal").waiting).toEqual([2]);
    expect(refusal(queue, add(2))).toBe("number_taken");
    expect(refusal(queue, add(4))).toBe("number_taken");
  });

  it("puts urgent patients first, the earlier urgent one before the later one", () => {
    const queue = play(add(1), add(2), add(3, true), add(4), urgent(4));
    expect(waiting(queue)).toEqual([3, 4, 1, 2]);
  });

  it("gives patients their old place when they are no longer urgent", () => {
    const queue = play(add(1), add(2), add(3), urgent(3), urgent(3, false));
    expect(waiting(queue)).toEqual([1, 2, 3]);
    expect(waiting(play(add(1), add(2), urgent(1), urgent(1, false)))).toEqual([1, 2]);
  });
});

describe("patients who are not there", () => {
  it("frees the doctor when the called patient does not come", () => {
    const queue = play(add(1), add(2), next(null), notThere(1));
    expect(current(queue)).toBeNull();
    expect(waiting(queue)).toEqual([2]);
    expect(queue.visits[0]?.status).toBe("not_there");
  });

  it("puts a missed patient behind the next one, who has already been told to come in", () => {
    const queue = play(add(1), add(2), add(3), next(null), notThere(1), putBack(1));
    expect(waiting(queue)).toEqual([2, 1, 3]);
  });

  it("gives the old place back when the number has not come up yet", () => {
    const queue = play(add(1), add(2), add(3), add(4), notThere(3), putBack(3));
    expect(waiting(queue)).toEqual([1, 2, 3, 4]);
  });

  it("keeps a returning urgent patient urgent", () => {
    const queue = play(add(1, true), add(2), add(3), next(null), notThere(1), putBack(1));
    expect(waiting(queue)).toEqual([1, 2, 3]);
  });

  it("takes back a patient who was already seen, for example with a laboratory result", () => {
    const queue = play(add(1), add(2), add(3), next(null), next(1), putBack(1));
    expect(current(queue)).toBe(2);
    expect(waiting(queue)).toEqual([3, 1]);
  });
});

describe("breaks", () => {
  const onBreak = play(add(1), add(2), next(null), {
    type: "break_started",
    doctor: "rao",
    after: 1,
    minutes: 15,
  });

  it("finishes the current patient and calls nobody", () => {
    expect(current(onBreak)).toBeNull();
    expect(onBreak.visits[0]?.status).toBe("done");
    expect(lineOf(onBreak, "rao").pause).toEqual({ since: 3 * MINUTE, minutes: 15 });
    expect(refusal(onBreak, next(null))).toBe("on_break");
  });

  it("goes on after the break", () => {
    const back = step(onBreak, { type: "break_ended", doctor: "rao", at: 20 * MINUTE });
    if ("refused" in back) throw new Error(back.refused);
    expect(lineOf(back.queue, "rao").pause).toBeNull();
    expect(refusal(back.queue, next(null))).toBeNull();
    expect(refusal(back.queue, { type: "break_ended", doctor: "rao" })).toBe("not_on_break");
  });
});

describe("two people acting at once", () => {
  it("does not skip a patient when next is pressed twice", () => {
    const queue = play(add(1), add(2), add(3), next(null), next(1));
    expect(refusal(queue, next(1))).toBe("changed_meanwhile");
    expect(current(queue)).toBe(2);
  });

  it("does not take a break for a patient who has already left", () => {
    const queue = play(add(1), add(2), next(null), next(1));
    expect(refusal(queue, { type: "break_started", doctor: "rao", after: 1, minutes: 10 })).toBe(
      "changed_meanwhile",
    );
  });

  it("refuses the second of two equal actions", () => {
    const queue = play(add(1), add(2), add(3), urgent(2), notThere(3));
    expect(refusal(queue, urgent(2))).toBe("already_so");
    expect(refusal(queue, notThere(3))).toBe("not_in_queue");
    expect(refusal(queue, putBack(1))).toBe("already_in_queue");
    expect(refusal(queue, urgent(3))).toBe("not_waiting");
  });

  it("refuses numbers and calls that make no sense", () => {
    expect(refusal(emptyQueue, next(null))).toBe("nobody_waiting");
    for (const event of [urgent(1), notThere(1), putBack(1)]) {
      expect(refusal(emptyQueue, event)).toBe("unknown_number");
    }
  });
});

it("measures how long each called number kept the doctor busy", () => {
  const at = (minutes: number, event: QueueEvent): TimedEvent => ({
    ...event,
    at: minutes * MINUTE,
  });
  const queue = replay([
    at(0, add(1)),
    at(1, add(2)),
    at(10, next(null)),
    at(18, next(1)),
    at(20, notThere(2)),
  ]);
  expect(lineOf(queue, "rao").busyMinutes).toEqual([8, 2]);
});

describe("random days", () => {
  const doctors = ["rao", "iqbal"];

  /** Any event, possible or not, so that refusals are tested as well. */
  function randomEvent(queue: Queue, random: () => number): QueueEvent {
    const doctor = doctors[Math.floor(random() * doctors.length)] ?? "rao";
    const number = 1 + Math.floor(random() * (queue.visits.length + 1));
    const after = random() < 0.8 ? (lineOf(queue, doctor).current?.number ?? null) : number;
    const kind = random();
    if (kind < 0.3) {
      return { type: "added", number: queue.visits.length + 1, doctor, urgent: random() < 0.2 };
    }
    if (kind < 0.55) return { type: "next", doctor, after };
    if (kind < 0.65) return { type: "urgency_changed", number, urgent: random() < 0.5 };
    if (kind < 0.8) return { type: "not_there", number };
    if (kind < 0.9) return { type: "put_back", number };
    if (kind < 0.95) return { type: "break_started", doctor, after, minutes: 10 };
    return { type: "break_ended", doctor };
  }

  it.each(Array.from({ length: 50 }, (_, seed) => seed))("keeps every promise, day %i", (seed) => {
    const random = createRandom(seed);
    let queue = emptyQueue;
    const accepted: TimedEvent[] = [];

    for (let at = 0; at < 200; at++) {
      const event = { ...randomEvent(queue, random), at };
      const outcome = step(queue, event);
      if ("refused" in outcome) continue;
      const before = queue;
      queue = outcome.queue;
      accepted.push(event);

      for (const doctor of doctors) {
        const line = lineOf(queue, doctor);
        const own = queue.visits.filter((visit) => visit.doctor === doctor);
        const numbers = (status: string) =>
          own.filter((visit) => visit.status === status).map((visit) => visit.number);

        // Everybody is in exactly one place.
        expect(line.waiting.toSorted((a, b) => a - b)).toEqual(numbers("waiting"));
        expect(line.current ? [line.current.number] : []).toEqual(numbers("called"));
        if (line.pause) expect(line.current).toBeNull();

        // No urgent patient waits behind a regular one.
        const flags = line.waiting.map((number) => queue.visits[number - 1]?.urgent);
        expect(flags.lastIndexOf(true)).toBeLessThan(
          flags.includes(false) ? flags.indexOf(false) : flags.length,
        );

        // The next regular patient keeps that place against everyone who is not urgent.
        const isRegular = (number: number) => queue.visits[number - 1]?.urgent === false;
        const nextBefore = lineOf(before, doctor).waiting.find(
          (number) => before.visits[number - 1]?.urgent === false,
        );
        if (event.type === "put_back" && nextBefore !== undefined) {
          expect(line.waiting.find(isRegular)).toBe(nextBefore);
        }
      }
    }

    expect(replay(accepted)).toEqual(queue);
  });
});
