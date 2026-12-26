import { readFile } from "node:fs/promises";
import pg from "pg";
import { getSettings } from "#server/settings.ts";

export type Database = Pick<pg.ClientBase, "query">;

/** Next.js may load this module more than once in a process, but there must be only one pool. */
const shared = globalThis as typeof globalThis & { clinicQueuePool?: pg.Pool };

export function getPool(): pg.Pool {
  return (shared.clinicQueuePool ??= createPool(getSettings().DATABASE_URL));
}

export function createPool(connectionString: string): pg.Pool {
  const pool = new pg.Pool({ connectionString, max: 10, connectionTimeoutMillis: 5000 });
  // Without a listener, one lost idle connection would end the whole process.
  pool.on("error", (error) => {
    console.error(`Lost a database connection: ${error.message}`);
  });
  return pool;
}

export async function transaction<T>(
  pool: pg.Pool,
  work: (database: Database) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let broken = false;
  try {
    await client.query("begin");
    const result = await work(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => {
      broken = true;
    });
    throw error;
  } finally {
    client.release(broken);
  }
}

export async function createTables(database: Database): Promise<void> {
  await database.query(await readFile("db/schema.sql", "utf8"));
}
