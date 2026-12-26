import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { createPool } from "#server/database.ts";
import { createDayLoader, type Day } from "#server/day.ts";
import { Feed } from "#server/feed.ts";
import { listenForChanges } from "#server/listener.ts";
import { TEST_DATABASE_URL, add, clear, clinic, send } from "./helpers.ts";

const pool = createPool(TEST_DATABASE_URL);
const stops: (() => unknown)[] = [];

beforeEach(() => clear(pool));
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  vi.restoreAllMocks();
});
afterAll(() => pool.end());

/** What a server process does for its screens, without the regular refresh. */
function startWatching() {
  const seen: Day[] = [];
  const feed = new Feed(createDayLoader(pool, clinic));
  stops.push(
    listenForChanges(TEST_DATABASE_URL, () => {
      feed.refresh();
    }),
    feed.watch(
      (day) => seen.push(day),
      () => undefined,
    ),
  );
  return { last: () => seen.at(-1)?.queue.visits.length, seen };
}

const listeners = async (): Promise<number[]> => {
  const { rows } = await pool.query<{ pid: number }>(
    "select pid from pg_stat_activity where datname = current_database() and query like 'listen %'",
  );
  return rows.map(({ pid }) => pid);
};

it("reaches the screens of another server process", async () => {
  const other = spawn(process.execPath, ["tests/database/watcher.ts"], {
    stdio: ["ignore", "pipe", "inherit"],
  });
  stops.push(() => other.kill());
  const versions: number[] = [];
  createInterface(other.stdout).on("line", (line) => versions.push(Number(line)));
  await vi.waitFor(() => {
    expect(versions).toHaveLength(1);
  }, 10_000);

  for (const name of ["Asha", "Ravi", "Meena"]) {
    const result = await send(pool, add(name));
    if (!result.ok) throw new Error(result.refused);
    await vi.waitFor(() => {
      expect(versions.at(-1)).toBe(result.version);
    }, 2000);
  }
}, 20_000);

it("ends on the newest state after many changes at once", async () => {
  const screen = startWatching();
  await vi.waitFor(() => {
    expect(screen.last()).toBe(0);
  }, 5000);
  await Promise.all(Array.from({ length: 30 }, (_, i) => send(pool, add(`Patient ${i}`))));
  await vi.waitFor(() => {
    expect(screen.last()).toBe(30);
  }, 5000);
  const versions = screen.seen.map((day) => day.version);
  expect(versions).toEqual(versions.toSorted((a, b) => a - b));
});

it("catches up with changes that it missed while its connection was down", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const screen = startWatching();
  await send(pool, add("Asha"));
  await vi.waitFor(() => {
    expect(screen.last()).toBe(1);
  }, 5000);

  const [pid] = await listeners();
  await pool.query("select pg_terminate_backend($1)", [pid]);
  await send(pool, add("Ravi"));
  // No further change follows. Only the new connection can bring the news.
  await vi.waitFor(() => {
    expect(screen.last()).toBe(2);
  }, 5000);
  expect(await listeners()).toHaveLength(1);
});
