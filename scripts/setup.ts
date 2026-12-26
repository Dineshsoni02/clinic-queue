/** Prepares this computer: writes .env if there is none yet, and creates the tables. */
import { randomBytes, randomInt } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { getClinic } from "#server/clinic.ts";
import { createPool, createTables } from "#server/database.ts";
import { getSettings } from "#server/settings.ts";

if (!existsSync(".env")) {
  const secret = randomBytes(32).toString("base64url");
  const pin = randomInt(1_000_000).toString().padStart(6, "0");
  const settings = readFileSync(".env.example", "utf8")
    .replace("SESSION_SECRET=", `SESSION_SECRET=${secret}`)
    .replace("STAFF_PIN=", `STAFF_PIN=${pin}`);
  writeFileSync(".env", settings, { mode: 0o600 });
}
process.loadEnvFile();

const { DATABASE_URL, STAFF_PIN } = getSettings();
const pool = createPool(DATABASE_URL);
try {
  await createTables(pool);
  console.log(`${getClinic().name} is ready. The PIN for the staff is ${STAFF_PIN}.`);
} catch (error) {
  console.error(`Cannot use the database at ${new URL(DATABASE_URL).host}:`, error);
  console.error('Is it running? Start it with "docker compose up -d --wait".');
  process.exitCode = 1;
} finally {
  await pool.end();
}
