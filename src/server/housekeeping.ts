import type { Clinic } from "#server/clinic.ts";
import type { Database } from "#server/database.ts";

/** Deletes the names and private links of all days that are over. The events stay, without names. */
export async function deletePastPatients(database: Database, clinic: Clinic): Promise<number> {
  const { rowCount } = await database.query(
    "delete from patients where day < (clock_timestamp() at time zone $1)::date",
    [clinic.timeZone],
  );
  await database.query("delete from wrong_pins where at < clock_timestamp() - interval '1 day'");
  return rowCount ?? 0;
}
