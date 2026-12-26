import {
  announcedReturn,
  expectedTimes,
  type DoctorDay,
  type Range,
} from "#queue/expected-time.ts";
import { lineOf, replay, type DoctorId, type Queue, type TimedEvent } from "#queue/rules.ts";
import { doctorOn, type Clinic } from "#server/clinic.ts";
import type { Database } from "#server/database.ts";
import { MINUTE } from "#time.ts";

export type StoredDay = {
  /** In the clinic's time zone, for example "2026-12-26". */
  date: string;
  /** The database clock, because server processes on several machines may disagree. */
  now: number;
  /** Id of the last event of all days. It only grows, so an older state can be recognised. */
  version: number;
  events: TimedEvent[];
  patients: { number: number; name: string; key: string }[];
};

export type Day = Omit<StoredDay, "events" | "patients"> & {
  queue: Queue;
  /** The names, by number. Nothing else in a day may show who a patient is. */
  patients: ReadonlyMap<number, { name: string; key: string }>;
  numbersByKey: ReadonlyMap<string, number>;
  /** Until when a doctor is away, for those who are away. */
  returns: ReadonlyMap<DoctorId, number>;
  /** When each waiting patient will probably be called. */
  expected: ReadonlyMap<number, Range>;
  /** The same for someone who joins the line of a doctor now. */
  expectedForNew: ReadonlyMap<DoctorId, Range>;
};

/** One statement, so that events and names belong to the same moment. */
const READ_DAY = `
  with today as (
    select clock_timestamp() as time, (clock_timestamp() at time zone $1)::date as date
  )
  select
    today.date::text as date,
    floor(extract(epoch from today.time) * 1000)::float8 as now,
    (select coalesce(max(id), 0)::float8 from events) as version,
    (select coalesce(json_agg(event order by id), '[]') from events where day = today.date)
      as events,
    (select coalesce(json_agg(json_build_object('number', number, 'name', name, 'key', link_key)), '[]')
      from patients where day = today.date) as patients
  from today`;

export async function readDay(database: Database, timeZone: string): Promise<StoredDay> {
  const { rows } = await database.query<StoredDay>(READ_DAY, [timeZone]);
  const [day] = rows;
  if (!day) throw new Error("The database did not return a day");
  return day;
}

type Visits = ReadonlyMap<DoctorId, readonly number[]>;

/** Returns a function that loads the current day. It reads the days before only once per day. */
export function createDayLoader(database: Database, clinic: Clinic): () => Promise<Day> {
  let earlier: { date: string; visits: Visits } | undefined;
  return async () => {
    const stored = await readDay(database, clinic.timeZone);
    if (earlier?.date !== stored.date) {
      earlier = { date: stored.date, visits: await readEarlierVisits(database, stored.date) };
    }
    return toDay(stored, clinic, earlier.visits);
  };
}

function toDay({ events, patients, ...day }: StoredDay, clinic: Clinic, earlier: Visits): Day {
  const queue = replay(events);
  // Full minutes, so that all processes show the same range during a minute.
  const minute = Math.floor(day.now / MINUTE) * MINUTE;
  const expected = new Map<number, Range>();
  const expectedForNew = new Map<DoctorId, Range>();
  const returns = new Map<DoctorId, number>();

  for (const doctor of clinic.doctors) {
    const line = lineOf(queue, doctor.id);
    const known: DoctorDay = doctorOn(
      day.date,
      doctor,
      clinic.timeZone,
      earlier.get(doctor.id) ?? [],
    );
    const withNew = { ...line, waiting: [...line.waiting, queue.visits.length + 1] };
    expectedTimes(withNew, known, minute).forEach((range, position) => {
      const number = line.waiting[position];
      if (number === undefined) expectedForNew.set(doctor.id, range);
      else expected.set(number, range);
    });
    const back = announcedReturn(line, known);
    if (back !== null) returns.set(doctor.id, back);
  }

  return {
    ...day,
    queue,
    patients: new Map(patients.map(({ number, name, key }) => [number, { name, key }])),
    numbersByKey: new Map(patients.map(({ number, key }) => [key, number])),
    returns,
    expected,
    expectedForNew,
  };
}

/** How long the visits of the last seven clinic days took. */
async function readEarlierVisits(database: Database, date: string): Promise<Visits> {
  const { rows } = await database.query<{ events: TimedEvent[] }>(
    `select json_agg(event order by id) as events from events
     where day in (select distinct day from events where day < $1 order by day desc limit 7)
     group by day order by day`,
    [date],
  );
  const visits = new Map<DoctorId, readonly number[]>();
  for (const { events } of rows) {
    for (const [doctor, { busyMinutes }] of Object.entries(replay(events).lines)) {
      visits.set(doctor, [...(visits.get(doctor) ?? []), ...busyMinutes]);
    }
  }
  return visits;
}
