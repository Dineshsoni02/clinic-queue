import pg from "pg";
import { TEST_DATABASE_URL } from "./helpers.ts";
import { createTables } from "#server/database.ts";

/** Creates an empty test database next to the real one, which stays untouched. */
export default async function setup(): Promise<void> {
  const url = new URL(TEST_DATABASE_URL);
  const name = url.pathname.slice(1);
  url.pathname = "/postgres";
  await connected(url.href, async (admin) => {
    await admin.query(`drop database if exists ${name} with (force)`);
    await admin.query(`create database ${name}`);
  });
  await connected(TEST_DATABASE_URL, createTables);
}

async function connected(
  connectionString: string,
  work: (client: pg.Client) => Promise<void>,
): Promise<void> {
  const client = new pg.Client({ connectionString });
  await client.connect().catch((error: unknown) => {
    throw new Error("No test database. Start it with: docker compose up -d --wait", {
      cause: error,
    });
  });
  try {
    await work(client);
  } finally {
    await client.end();
  }
}
