import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  connectLive,
  LONGEST_PAUSE_MS,
  PATIENCE_MS,
  SILENCE_MS,
  type LiveConnection,
} from "#screens/live-connection.ts";

type State = { version: number };

class FakeEventSource extends EventTarget {
  static all: FakeEventSource[] = [];
  static get open(): FakeEventSource[] {
    return FakeEventSource.all.filter((source) => !source.closed);
  }
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;

  constructor() {
    super();
    FakeEventSource.all.push(this);
  }
  close(): void {
    this.closed = true;
  }
  send(version: number): void {
    this.onmessage?.({ data: JSON.stringify({ version }) });
  }
}

let page: EventTarget & { visibilityState: string };
let shown: string[];
let connection: LiveConnection;

/** The only open stream. */
function stream(): FakeEventSource {
  const [source, ...others] = FakeEventSource.open;
  if (!source || others.length > 0) throw new Error(`${FakeEventSource.open.length} open streams`);
  return source;
}

function setVisible(visible: boolean): void {
  page.visibilityState = visible ? "visible" : "hidden";
  page.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeEventSource.all = [];
  page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("EventSource", FakeEventSource);
  shown = [];
  connection = connectLive<State>("/api/live/room", {
    onState: ({ version }) => shown.push(`state ${version}`),
    onStatus: (status) => shown.push(status),
    onGone: () => shown.push("gone"),
  });
});

afterEach(() => {
  connection.stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the live connection of a screen", () => {
  it("does not show a state that is older than the one on the screen", () => {
    stream().send(7);
    stream().send(6);
    stream().send(8);
    expect(shown).toEqual(["state 7", "state 8"]);
  });

  it("starts again with a new stream when the phone wakes up, and says that it is checking", () => {
    stream().send(1);
    const beforeSleep = stream();
    setVisible(false);
    expect(FakeEventSource.open).toEqual([]);
    vi.advanceTimersByTime(10 * 60_000);
    expect(shown).toEqual(["state 1"]);

    setVisible(true);
    expect(stream()).not.toBe(beforeSleep);
    expect(shown).toEqual(["state 1", "checking"]);
    stream().send(5);
    expect(shown).toEqual(["state 1", "checking", "live", "state 5"]);
  });

  it("does not flicker when someone looks at another app for a moment", () => {
    stream().send(1);
    setVisible(false);
    vi.advanceTimersByTime(5000);
    setVisible(true);
    stream().send(2);
    expect(shown).toEqual(["state 1", "state 2"]);
  });

  it("notices that the computer was asleep, although no timer ran and no event came", () => {
    stream().send(1);
    const beforeSleep = stream();
    vi.setSystemTime(Date.now() + 60 * 60_000);
    vi.advanceTimersByTime(1000);
    expect(shown).toEqual(["state 1", "checking"]);
    expect(stream()).not.toBe(beforeSleep);
  });

  it("does not show the old states that the network delivers after a sleep", () => {
    stream().send(1);
    const beforeSleep = stream();
    vi.setSystemTime(Date.now() + 10 * 60_000);
    beforeSleep.send(2);
    expect(stream()).not.toBe(beforeSleep);
    stream().send(9);
    expect(shown).toEqual(["state 1", "checking", "live", "state 9"]);
  });

  it("replaces a stream that looks open but has gone quiet", () => {
    stream().send(1);
    const quiet = stream();
    vi.advanceTimersByTime(SILENCE_MS + 2000);
    expect(stream()).not.toBe(quiet);
    stream().send(1);
    expect(shown).toEqual(["state 1", "checking", "live", "state 1"]);
  });

  it("says that there is no connection, and goes on trying with longer pauses", () => {
    stream().send(1);
    stream().onerror?.();
    vi.advanceTimersByTime(PATIENCE_MS - 1);
    expect(shown).toEqual(["state 1"]);
    vi.advanceTimersByTime(1);
    expect(shown).toEqual(["state 1", "lost"]);

    let longest = 0;
    for (let attempt = 0; attempt < 12; attempt++) {
      const before = Date.now();
      while (FakeEventSource.open.length === 0) vi.advanceTimersByTime(100);
      longest = Math.max(longest, Date.now() - before);
      stream().onerror?.();
    }
    expect(longest).toBeGreaterThan(LONGEST_PAUSE_MS / 2);
    expect(longest).toBeLessThanOrEqual(LONGEST_PAUSE_MS + 100);

    vi.advanceTimersByTime(LONGEST_PAUSE_MS);
    stream().send(9);
    expect(shown).toEqual(["state 1", "lost", "live", "state 9"]);
  });

  it("tries at once when the network is back", () => {
    stream().send(1);
    stream().onerror?.();
    expect(FakeEventSource.open).toEqual([]);
    window.dispatchEvent(new Event("online"));
    stream().send(2);
    expect(shown).toEqual(["state 1", "state 2"]);
  });

  it("does not trust a stream that does not deliver the result of an own action", () => {
    stream().send(1);
    const dead = stream();
    connection.expect(2);
    vi.advanceTimersByTime(1500);
    expect(stream()).not.toBe(dead);

    stream().send(2);
    const healthy = stream();
    connection.expect(2);
    vi.advanceTimersByTime(1500);
    expect(stream()).toBe(healthy);
  });

  it("stops for good when the server has nothing more to show", () => {
    stream().dispatchEvent(new Event("gone"));
    window.dispatchEvent(new Event("online"));
    vi.advanceTimersByTime(5 * 60_000);
    expect(shown).toEqual(["gone"]);
    expect(FakeEventSource.open).toEqual([]);
  });
});
