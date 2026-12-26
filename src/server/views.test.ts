import { describe, expect, it } from "vitest";
import { expectedTimes } from "#queue/expected-time.ts";
import { lineOf, replay, type QueueEvent } from "#queue/rules.ts";
import { doctorOn, type Clinic } from "#server/clinic.ts";
import type { Day } from "#server/day.ts";
import { doctorView, patientView, receptionView, roomView } from "#server/views.ts";
import { MINUTE } from "#time.ts";

const clinic: Clinic = {
  name: "Test clinic",
  timeZone: "UTC",
  doctors: [
    { id: "rao", name: "Dr. Rao", room: "1", startsAt: "00:00", break: null, usualMinutes: 10 },
    { id: "iqbal", name: "Dr. Iqbal", room: "2", startsAt: "00:00", break: null, usualMinutes: 10 },
  ],
};
const names = ["Asha Verma", "Ravi Nair", "Meena Das", "Kiran Shah", "Leela Bose", "Omar Sheikh"];
const start = Date.UTC(2026, 0, 5, 10, 0);

const added = (number: number, doctor = "rao"): QueueEvent => ({
  type: "added",
  number,
  doctor,
  urgent: false,
});
const next = (after: number | null): QueueEvent => ({ type: "next", doctor: "rao", after });

/** The state after these events, which happen one minute apart. */
function dayWith(...events: QueueEvent[]): Day {
  const queue = replay(events.map((event, index) => ({ ...event, at: start + index * MINUTE })));
  const now = start + events.length * MINUTE;
  const line = lineOf(queue, "rao");
  const [rao] = clinic.doctors;
  if (!rao) throw new Error("No doctor");
  const ranges = expectedTimes(line, doctorOn("2026-01-05", rao, "UTC", []), now);
  const patients = queue.visits.map(({ number }) => {
    return { number, name: names[number - 1] ?? "", key: `key-${number}` };
  });
  return {
    date: "2026-01-05",
    version: events.length,
    now,
    queue,
    patients: new Map(patients.map((patient) => [patient.number, patient])),
    numbersByKey: new Map(patients.map(({ key, number }) => [key, number])),
    returns: new Map(line.pause ? [["rao", line.pause.since + line.pause.minutes * MINUTE]] : []),
    expected: new Map(ranges.map((range, index) => [line.waiting[index] ?? 0, range])),
    expectedForNew: new Map(),
  };
}

const six = [1, 2, 3, 4, 5, 6].map((number) => added(number));

describe("names", () => {
  const day = dayWith(...six, next(null));

  it("never appear on the patient's page or in the waiting room", () => {
    const shown = JSON.stringify([
      roomView(day, clinic),
      ...names.map((_, index) => patientView(day, clinic, `key-${index + 1}`)),
    ]);
    for (const name of names.flatMap((full) => full.split(" "))) expect(shown).not.toContain(name);
    expect(shown).not.toContain("key-");
  });

  it("appear for the staff, and for a doctor only those of the own patients", () => {
    const mixed = dayWith(added(1), added(2, "iqbal"));
    expect(JSON.stringify(receptionView(mixed, clinic))).toContain("Ravi Nair");
    expect(JSON.stringify(doctorView(mixed, clinic, "rao"))).toContain("Asha Verma");
    expect(JSON.stringify(doctorView(mixed, clinic, "rao"))).not.toContain("Ravi Nair");
    expect(doctorView(mixed, clinic, "nobody")).toBeNull();
  });
});

describe("the patient's page", () => {
  const page = (number: number, ...events: QueueEvent[]) =>
    patientView(dayWith(...six, ...events), clinic, `key-${number}`);

  it("says how many are ahead, what is being seen now and when to be back", () => {
    const view = page(6, next(null), next(1));
    expect(view).toMatchObject({ number: 6, doctor: "Dr. Rao", room: "1", current: 2 });
    if (view?.turn.state !== "waiting") throw new Error("Should be waiting");
    expect(view.turn.ahead).toBe(3);
    expect(view.turn.backAt).toBe(view.turn.from - 10 * MINUTE);
  });

  it("tells the next patient to come in, but not one who has an hour left", () => {
    expect(page(2, next(null))?.turn).toMatchObject({ ahead: 0, comeIn: true });
    const long = dayWith(...six, next(null));
    long.expected = new Map([[6, { from: long.now + 60 * MINUTE, to: long.now, middle: 0 }]]);
    expect(patientView(long, clinic, "key-6")?.turn).toMatchObject({ comeIn: false });
  });

  it("knows the states after waiting", () => {
    expect(page(1, next(null))?.turn).toEqual({ state: "called" });
    expect(page(1, next(null), { type: "not_there", number: 1 })?.turn).toEqual({
      state: "not_there",
    });
    expect(page(1, next(null), next(1))?.turn).toEqual({ state: "done" });
  });

  it("announces a break", () => {
    const view = page(3, next(null), {
      type: "break_started",
      doctor: "rao",
      after: 1,
      minutes: 20,
    });
    expect(view?.absence).toEqual({ kind: "break", until: start + 27 * MINUTE });
  });

  it("is empty for a link that does not exist", () => {
    expect(patientView(dayWith(...six), clinic, "key-7")).toBeNull();
    expect(patientView(dayWith(...six), clinic, "")).toBeNull();
  });
});
