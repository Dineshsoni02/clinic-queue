/** Runs once when a server process starts. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { startHousekeeping } = await import("#server/housekeeping.ts");
  const { endStreams } = await import("#server/live.ts");
  startHousekeeping();
  process.once("SIGTERM", endStreams);
  process.once("SIGINT", endStreams);
}
