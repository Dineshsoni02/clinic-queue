export const PORT = 3200;
export const PIN = "246810";
export const DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? "postgres://clinic:clinic@127.0.0.1:55320/clinic_queue_e2e";
/** The ids of the running server processes. */
export const SERVERS_FILE = "test-results/servers.json";
