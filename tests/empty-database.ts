import pg from "pg";
import { createTables } from "#server/database.ts";

/** Creates a database with empty tables next to the real one. An older test database goes first. */
export async function createEmptyDatabase(connectionString: string): Promise<void> {
  const url = new URL(connectionString);
  const name = url.pathname.slice(1);
  url.pathname = "/postgres";
  await connected(url.href, async (admin) => {
    await admin.query(`drop database if exists ${name} with (force)`);
    await admin.query(`create database ${name}`);
  });
  await connected(connectionString, createTables);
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
