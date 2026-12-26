/**
 * Runs the built app as two server processes behind one port, with a database of their own. New
 * connections go to both in turn, and a process that ends is replaced. The tests find the process
 * ids in a file, so that they can end one.
 */
import cluster from "node:cluster";
import { mkdirSync, writeFileSync } from "node:fs";
import { createEmptyDatabase } from "../empty-database.ts";
import { getSettings } from "#server/settings.ts";
import { PORT, SERVERS_FILE } from "./settings.ts";

await createEmptyDatabase(getSettings().DATABASE_URL);

cluster.schedulingPolicy = cluster.SCHED_RR;
cluster.setupPrimary({
  exec: "node_modules/next/dist/bin/next",
  args: ["start", "--port", String(PORT)],
});
cluster.on("listening", () => {
  const ids = Object.values(cluster.workers ?? {}).map((worker) => worker?.process.pid);
  mkdirSync("test-results", { recursive: true });
  writeFileSync(SERVERS_FILE, JSON.stringify(ids));
});
cluster.on("exit", () => cluster.fork());
cluster.fork();
cluster.fork();
