import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyQueue } from "#queue/rules.ts";
import type { Day } from "#server/day.ts";
import { Feed } from "#server/feed.ts";

/** Loads that the test finishes by hand, in any order it likes. */
function createLoads() {
  const loads: { finish: (version: number, now?: number) => void; break: () => void }[] = [];
  const load = () =>
    new Promise<Day>((resolve, reject) => {
      loads.push({
        finish: (version, now = 0) => {
          resolve({
            date: "2026-01-05",
            now,
            version,
            queue: emptyQueue,
            patients: new Map(),
            numbersByKey: new Map(),
            returns: new Map(),
            expected: new Map(),
            expectedForNew: new Map(),
          });
        },
        break: () => {
          reject(new Error("No database"));
        },
      });
    });
  return { load, loads };
}

/** Lets everything run that is already decided. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

function watch(feed: Feed) {
  const versions: number[] = [];
  const fail = vi.fn();
  const stop = feed.watch((day) => versions.push(day.version), fail);
  return { versions, fail, stop };
}

describe("feed", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("loads once for all changes that come in while it is loading", async () => {
    const { load, loads } = createLoads();
    const feed = new Feed(load);
    const screen = watch(feed);
    for (let i = 0; i < 10; i++) feed.refresh();
    expect(loads).toHaveLength(1);
    loads[0]?.finish(1);
    await settle();
    expect(loads).toHaveLength(2);
    loads[1]?.finish(11);
    await settle();
    expect(loads).toHaveLength(2);
    expect(screen.versions).toEqual([1, 11]);
  });

  it("never shows a new screen the result of a load that started before it came", async () => {
    const { load, loads } = createLoads();
    const feed = new Feed(load);
    const first = watch(feed);
    // The first load has read version 1. Then version 2 is stored, and a second screen connects.
    const second = watch(feed);
    loads[0]?.finish(1);
    await settle();
    expect(first.versions).toEqual([1]);
    expect(second.versions).toEqual([]);
    loads[1]?.finish(2);
    await settle();
    expect(second.versions).toEqual([2]);
  });

  it("does not repeat itself when nothing has changed, except after a while", async () => {
    const { load, loads } = createLoads();
    const feed = new Feed(load);
    const screen = watch(feed);
    loads[0]?.finish(1, 0);
    await settle();
    feed.refresh();
    loads[1]?.finish(1, 5000);
    await settle();
    expect(screen.versions).toEqual([1]);
    feed.refresh();
    loads[2]?.finish(1, 15_000);
    await settle();
    expect(screen.versions).toEqual([1, 1]);
  });

  it("tells the screens when the state cannot be loaded, and works again afterwards", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { load, loads } = createLoads();
    const feed = new Feed(load);
    const screen = watch(feed);
    loads[0]?.break();
    await settle();
    expect(screen.fail).toHaveBeenCalledOnce();
    expect(feed.size).toBe(0);

    const later = watch(feed);
    loads[1]?.finish(3);
    await settle();
    expect(later.versions).toEqual([3]);
  });

  it("keeps going when one screen is broken", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { load, loads } = createLoads();
    const feed = new Feed(load);
    feed.watch(() => {
      throw new Error("This connection is gone");
    }, vi.fn());
    const screen = watch(feed);
    loads[0]?.finish(1);
    await settle();
    loads[1]?.finish(2);
    await settle();
    expect(screen.versions).toEqual([2]);
    expect(feed.size).toBe(1);
  });

  it("does not load anything while nobody watches", async () => {
    const { load, loads } = createLoads();
    const feed = new Feed(load);
    feed.refresh();
    expect(loads).toHaveLength(0);
    const screen = watch(feed);
    screen.stop();
    loads[0]?.finish(1);
    await settle();
    expect(screen.versions).toEqual([]);
    feed.refresh();
    expect(loads).toHaveLength(1);
  });

  it("lets go of everyone when the process is about to stop", async () => {
    const { load, loads } = createLoads();
    const feed = new Feed(load);
    const screens = [watch(feed), watch(feed)];
    feed.close();
    loads[0]?.finish(1);
    await settle();
    for (const { versions, fail } of screens) {
      expect(fail).toHaveBeenCalledOnce();
      expect(versions).toEqual([]);
    }
    expect(feed.size).toBe(0);
  });
});
