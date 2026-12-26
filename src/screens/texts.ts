import type { Absence } from "#server/views.ts";
import { MINUTE, showClock } from "#time.ts";

/** Short form for lists: "10:40–11:05". */
export function shortRange(from: number, to: number, now: number, timeZone: string): string {
  return `${from <= now ? "now" : showClock(from, timeZone)}–${showClock(to, timeZone)}`;
}

/** Why a doctor calls nobody at the moment. It always stands below the name of the doctor. */
export function absenceText({ kind, until }: Absence, now: number, timeZone: string): string {
  const clock = showClock(until, timeZone);
  if (kind === "break") {
    return until > now ? `On a break until about ${clock}` : "Back from the break soon";
  }
  return until > now ? `Starts at ${clock}` : "Starts soon";
}

export function minutesSince(since: number, now: number): string {
  const minutes = Math.floor(Math.max(0, now - since) / MINUTE);
  if (minutes === 0) return "less than a minute";
  return minutes === 1 ? "1 minute" : `${minutes} minutes`;
}
