/** Every time in this project is in milliseconds since 1970. These functions deal with clocks. */

export const MINUTE = 60_000;

/** The clock in the clinic's time zone, for example "10:40". */
export function showClock(time: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" }).format(
    time,
  );
}

/** The moment at which the clocks in `timeZone` show `clock` ("09:00") on `day` ("2026-12-26"). */
export function timeOn(day: string, clock: string, timeZone: string): number {
  const wanted = Date.parse(`${day}T${clock}Z`);
  // Start as if the zone were UTC and correct the error, twice in case the first step crosses a
  // change between summer and winter time.
  let time = wanted;
  for (let i = 0; i < 2; i++) time += wanted - shownAt(time, timeZone);
  return time;
}

function shownAt(time: number, timeZone: string): number {
  const format = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    dateStyle: "short",
    timeStyle: "medium",
    hourCycle: "h23",
  });
  const part = Object.fromEntries(
    format.formatToParts(time).map(({ type, value }) => [type, value]),
  );
  return Date.parse(
    `${part.year}-${part.month}-${part.day}T${part.hour}:${part.minute}:${part.second}Z`,
  );
}
