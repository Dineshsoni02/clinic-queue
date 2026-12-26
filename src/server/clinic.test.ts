import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseClinic } from "#server/clinic.ts";

type File = { timeZone: string; doctors: Record<string, unknown>[] };

const sample = readFileSync("clinic.json", "utf8");
const changed = (change: (file: File) => void) => {
  const file = JSON.parse(sample) as File;
  change(file);
  return () => parseClinic(JSON.stringify(file));
};

describe("clinic file", () => {
  it("accepts the sample", () => {
    expect(parseClinic(sample).doctors).toHaveLength(3);
  });

  it("explains mistakes", () => {
    expect(changed((file) => (file.timeZone = "Kolkata"))).toThrow(/time zone/);
    expect(changed((file) => (file.doctors = []))).toThrow(/doctors/);
    expect(changed((file) => file.doctors.push({ ...file.doctors[0], id: "four" }))).toThrow(
      /doctors/,
    );
    expect(changed((file) => (file.doctors[1] = { ...file.doctors[0] }))).toThrow(/different ids/);
    expect(changed((file) => (file.doctors[0] = { ...file.doctors[0], startsAt: "9:00" }))).toThrow(
      /09:00/,
    );
  });
});
