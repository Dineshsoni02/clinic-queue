import { comeBackAt } from "#queue/expected-time.ts";
import { lineOf, type DoctorId } from "#queue/rules.ts";
import type { Clinic, Doctor } from "#server/clinic.ts";
import type { Day } from "#server/day.ts";

/** What each screen may know. A name leaves the server only through `receptionView` and `doctorView`. */

type State = { date: string; version: number; now: number };

/** The doctor is on a break or has not started yet. */
export type Absence = { kind: "break" | "before_start"; until: number };

export type Person = { number: number; name: string; urgent: boolean; path: string };
export type TimeRange = { from: number; to: number };
export type WaitingPerson = Person & TimeRange;

export type DoctorQueue = {
  id: DoctorId;
  name: string;
  room: string;
  absence: Absence | null;
  current: (Person & { since: number }) | null;
  waiting: WaitingPerson[];
  /** When someone who joins the line now will probably be called. */
  forNew: TimeRange;
  notThere: Person[];
  /** Patients who have been with the doctor, the last one first. */
  seen: Person[];
};

export type ReceptionView = State & { doctors: DoctorQueue[] };
export type DoctorView = State & { queue: DoctorQueue };

export type PatientView = State & {
  number: number;
  doctor: string;
  room: string;
  /** The number that is with the doctor now. */
  current: number | null;
  absence: Absence | null;
  turn:
    | { state: "waiting"; ahead: number; from: number; to: number; backAt: number; comeIn: boolean }
    | { state: "called" | "not_there" | "done" };
};

export type RoomDoctor = {
  id: DoctorId;
  name: string;
  room: string;
  absence: Absence | null;
  current: number | null;
  next: number[];
};

export type RoomView = State & { doctors: RoomDoctor[] };

export function receptionView(day: Day, clinic: Clinic): ReceptionView {
  return { ...stateOf(day), doctors: clinic.doctors.map((doctor) => queueOf(day, doctor)) };
}

export function doctorView(day: Day, clinic: Clinic, id: DoctorId): DoctorView | null {
  const doctor = clinic.doctors.find((known) => known.id === id);
  return doctor ? { ...stateOf(day), queue: queueOf(day, doctor) } : null;
}

export function patientView(day: Day, clinic: Clinic, key: string): PatientView | null {
  const number = day.numbersByKey.get(key);
  const visit = number === undefined ? undefined : day.queue.visits[number - 1];
  const doctor = clinic.doctors.find(({ id }) => id === visit?.doctor);
  if (!visit || !doctor) return null;

  const line = lineOf(day.queue, doctor.id);
  const { from, to } = shown(day, day.expected.get(visit.number));
  const backAt = comeBackAt(from);
  return {
    ...stateOf(day),
    number: visit.number,
    doctor: doctor.name,
    room: doctor.room,
    current: line.current?.number ?? null,
    absence: absenceOf(day, doctor.id),
    turn:
      visit.status === "waiting"
        ? {
            state: visit.status,
            ahead: line.waiting.indexOf(visit.number),
            from,
            to,
            backAt,
            comeIn: day.now >= backAt,
          }
        : { state: visit.status },
  };
}

export function roomView(day: Day, clinic: Clinic): RoomView {
  return {
    ...stateOf(day),
    doctors: clinic.doctors.map(({ id, name, room }) => {
      const line = lineOf(day.queue, id);
      return {
        id,
        name,
        room,
        absence: absenceOf(day, id),
        current: line.current?.number ?? null,
        next: line.waiting.slice(0, 3),
      };
    }),
  };
}

function stateOf({ date, version, now }: Day): State {
  return { date, version, now };
}

function shown(day: Day, range: TimeRange | undefined): TimeRange {
  return { from: range?.from ?? day.now, to: range?.to ?? day.now };
}

function absenceOf(day: Day, id: DoctorId): Absence | null {
  const until = day.returns.get(id);
  if (until === undefined) return null;
  return { kind: lineOf(day.queue, id).pause ? "break" : "before_start", until };
}

function queueOf(day: Day, { id, name, room }: Doctor): DoctorQueue {
  const line = lineOf(day.queue, id);
  const person = (number: number): Person => {
    const patient = day.patients.get(number);
    return {
      number,
      name: patient?.name ?? "",
      urgent: day.queue.visits[number - 1]?.urgent ?? false,
      path: patient ? `/p/${patient.key}` : "",
    };
  };
  const own = (status: string) =>
    day.queue.visits
      .filter((visit) => visit.doctor === id && visit.status === status)
      .map((visit) => person(visit.number));

  return {
    id,
    name,
    room,
    absence: absenceOf(day, id),
    current: line.current && { ...person(line.current.number), since: line.current.since },
    waiting: line.waiting.map((number) => ({
      ...person(number),
      ...shown(day, day.expected.get(number)),
    })),
    forNew: shown(day, day.expectedForNew.get(id)),
    notThere: own("not_there"),
    seen: own("done").reverse(),
  };
}
