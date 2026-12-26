import type { Day } from "#server/day.ts";

type Watcher = {
  show: (day: Day) => void;
  fail: () => void;
  /** The first load that started after this watcher came. Earlier ones may be out of date. */
  firstLoad: number;
  version: number;
  shownAt: number;
};

/** Without news, a watcher gets a new state at most this often. */
const QUIET_MS = 10_000;

/**
 * Loads the day for all screens which are connected to this process: one load for all of them, and
 * one at a time. If changes come in while it runs, exactly one more load follows. So the last state
 * that everyone gets is never older than the last change.
 */
export class Feed {
  readonly #load: () => Promise<Day>;
  readonly #watchers = new Set<Watcher>();
  #loads = 0;
  #running = false;
  #again = false;

  constructor(load: () => Promise<Day>) {
    this.#load = load;
  }

  get size(): number {
    return this.#watchers.size;
  }

  /**
   * Calls `show` with the current state and after each change. If there will be no more states, it
   * calls `fail` once and forgets the watcher. Returns a function that ends the watching.
   */
  watch(show: (day: Day) => void, fail: () => void): () => void {
    const watcher: Watcher = {
      show,
      fail,
      firstLoad: this.#loads + 1,
      version: -1,
      shownAt: -Infinity,
    };
    this.#watchers.add(watcher);
    this.refresh();
    return () => {
      this.#watchers.delete(watcher);
    };
  }

  refresh(): void {
    if (this.#watchers.size === 0) return;
    this.#again = true;
    if (!this.#running) void this.#run();
  }

  /** Lets go of everyone, for example because this process is about to stop. */
  close(): void {
    const watchers = [...this.#watchers];
    this.#watchers.clear();
    for (const { fail } of watchers) fail();
  }

  async #run(): Promise<void> {
    this.#running = true;
    while (this.#again) {
      this.#again = false;
      const load = ++this.#loads;
      const day = await this.#load().catch((error: unknown) => {
        console.error("Could not load the day:", error);
        return null;
      });
      for (const watcher of [...this.#watchers]) {
        if (watcher.firstLoad <= load) this.#tell(watcher, day);
      }
    }
    this.#running = false;
  }

  #tell(watcher: Watcher, day: Day | null): void {
    try {
      if (!day) {
        this.#watchers.delete(watcher);
        watcher.fail();
      } else if (day.version > watcher.version || day.now >= watcher.shownAt + QUIET_MS) {
        watcher.version = day.version;
        watcher.shownAt = day.now;
        watcher.show(day);
      }
    } catch (error) {
      // One broken screen must not stop the news for all others.
      this.#watchers.delete(watcher);
      console.error("Could not update a screen:", error);
    }
  }
}
