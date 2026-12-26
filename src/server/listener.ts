import pg from "pg";
import { CHANNEL } from "#server/act.ts";

/**
 * Calls `onChange` when any server process has changed the queue. Notifications are lost while the
 * connection is down, so `onChange` is also called after every (re)connect. It has to happen after
 * LISTEN has taken effect: https://www.postgresql.org/docs/current/sql-listen.html
 */
export function listenForChanges(connectionString: string, onChange: () => void): () => void {
  let client: pg.Client | undefined;
  let timer: NodeJS.Timeout | undefined;
  let failures = 0;
  let stopped = false;

  function connect(): void {
    const current = new pg.Client({
      connectionString,
      keepAlive: true,
      connectionTimeoutMillis: 5000,
    });
    client = current;
    let lost = false;

    const reconnect = (error?: Error) => {
      if (lost || stopped) return;
      lost = true;
      if (error) console.error(`Lost the connection for changes: ${error.message}`);
      void current.end().catch(() => undefined);
      timer = setTimeout(connect, Math.min(250 * 2 ** failures++, 10_000));
    };

    current.on("error", reconnect);
    current.on("end", () => {
      reconnect();
    });
    current.on("notification", onChange);
    current
      .connect()
      .then(() => current.query(`listen ${CHANNEL}`))
      .then(() => {
        failures = 0;
        onChange();
      })
      .catch(reconnect);
  }

  connect();
  return () => {
    stopped = true;
    clearTimeout(timer);
    void client?.end().catch(() => undefined);
  };
}
