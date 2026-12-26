import { readFileSync } from "node:fs";
import { z } from "zod";
import type { DoctorDay } from "#queue/expected-time.ts";
import { getSettings } from "#server/settings.ts";
import { timeOn } from "#time.ts";

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "is not a time such as 09:00");

const doctorSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/, "may only have small letters, digits and hyphens"),
  name: z.string().min(1),
  room: z.string().min(1),
  startsAt: clock,
  break: z.object({ at: clock, minutes: z.int().min(5).max(240) }).nullable(),
  /** What the doctor thinks a visit usually takes. Only the first day depends on it. */
  usualMinutes: z.number().min(1).max(120),
});

const clinicSchema = z.object({
  name: z.string().min(1),
  timeZone: z.string().refine(isTimeZone, "is not a time zone such as Asia/Kolkata"),
  doctors: z
    .array(doctorSchema)
    .min(1)
    .max(3)
    .refine(
      (doctors) => new Set(doctors.map(({ id }) => id)).size === doctors.length,
      "need different ids",
    ),
});

export type Clinic = z.infer<typeof clinicSchema>;
export type Doctor = Clinic["doctors"][number];

export function parseClinic(text: string): Clinic {
  const result = clinicSchema.safeParse(JSON.parse(text));
  if (!result.success) {
    throw new Error(`The clinic file has mistakes.\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

let clinic: Clinic | undefined;

export function getClinic(): Clinic {
  return (clinic ??= parseClinic(readFileSync(getSettings().CLINIC_FILE, "utf8")));
}

/** Turns the clock times of the clinic file into moments of one day. */
export function doctorOn(
  day: string,
  doctor: Doctor,
  timeZone: string,
  earlierMinutes: readonly number[],
): DoctorDay {
  return {
    startsAt: timeOn(day, doctor.startsAt, timeZone),
    plannedBreak: doctor.break && {
      at: timeOn(day, doctor.break.at, timeZone),
      minutes: doctor.break.minutes,
    },
    usualMinutes: doctor.usualMinutes,
    earlierMinutes,
  };
}

function isTimeZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}
