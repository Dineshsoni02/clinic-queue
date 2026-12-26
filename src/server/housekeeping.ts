import { getClinic, type Clinic } from "#server/clinic.ts";
import { getPool, type Database } from "#server/database.ts";

const EVERY_MS = 10 * 60_000;

/** Deletes the names and private links of all days that are over. The events stay, without names. */
export async function deletePastPatients(database: Database, clinic: Clinic): Promise<number> {
  const { rowCount } = await database.query(
    "delete from patients where day < (clock_timestamp() at time zone $1)::date",
    [clinic.timeZone],
  );
  await database.query("delete from wrong_pins where at < clock_timestamp() - interval '1 day'");
  return rowCount ?? 0;
}

/**
 * Cleans up now and every ten minutes. Reading the settings first also means that a mistake in them
 * stops the server at once, and not when the first patient arrives.
 */
export function startHousekeeping(): void {
  const clinic = getClinic();
  const clean = () => {
    deletePastPatients(getPool(), clinic).catch((error: unknown) => {
      console.error("Could not delete the names of past days:", error);
    });
  };
  clean();
  setInterval(clean, EVERY_MS).unref();
}
