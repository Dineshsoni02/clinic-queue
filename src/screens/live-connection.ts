/**
 * - `live`: what the screen shows is current.
 * - `checking`: it may be old, for example because the phone was asleep. The answer comes soon.
 * - `lost`: there is no connection, and the state is from the last contact.
 */
export type LinkStatus = "live" | "checking" | "lost";

type Handlers<T> = {
  onState: (state: T) => void;
  onStatus: (status: LinkStatus) => void;
  /** The server has nothing more to show: the link has ended, or nobody is signed in. */
  onGone: () => void;
};

export type LiveConnection = {
  stop: () => void;
  /** After an own action: checks the connection if the result does not arrive soon. */
  expect: (version: number) => void;
};

/** The server sends a state at least every 15 seconds, so after this time something is wrong. */
export const SILENCE_MS = 25_000;
/** How long the screen may stay without an answer before it says so. */
export const PATIENCE_MS = 4000;
export const LONGEST_PAUSE_MS = 15_000;
const RESULT_MS = 1500;

type Timer = ReturnType<typeof setTimeout> | undefined;

/**
 * Keeps an event stream open while the page is visible, and never passes on an old state. Every
 * stream begins with the current state. So when a page comes back to the screen it starts a new
 * one, and does not wait for what the old one may still deliver.
 */
export function connectLive<T extends { version: number }>(
  url: string,
  { onState, onStatus, onGone }: Handlers<T>,
): LiveConnection {
  let source: EventSource | undefined;
  let status: LinkStatus = "live";
  let newest = 0;
  let heardAt = Date.now();
  let triedAt = Date.now();
  let failures = 0;
  let retryTimer: Timer;
  let patienceTimer: Timer;

  const isQuiet = () => Date.now() - Math.max(heardAt, triedAt) > SILENCE_MS;

  function setStatus(next: LinkStatus): void {
    if (next === status) return;
    status = next;
    onStatus(next);
  }

  function disconnect(): void {
    source?.close();
    source = undefined;
    clearTimeout(retryTimer);
  }

  function pause(): void {
    disconnect();
    clearTimeout(patienceTimer);
    patienceTimer = undefined;
  }

  /** Runs from the moment the connection was lost, however many attempts there are. */
  function startPatience(): void {
    patienceTimer ??= setTimeout(() => {
      setStatus("lost");
    }, PATIENCE_MS);
  }

  function connect(): void {
    disconnect();
    startPatience();
    triedAt = Date.now();
    source = new EventSource(url);
    source.onmessage = (event: MessageEvent<string>) => {
      // After a long silence, this may be what the network has kept for us while we were asleep.
      if (isQuiet()) {
        check();
        return;
      }
      const state = JSON.parse(event.data) as T;
      heardAt = Date.now();
      failures = 0;
      clearTimeout(patienceTimer);
      patienceTimer = undefined;
      if (state.version < newest) return;
      newest = state.version;
      setStatus("live");
      onState(state);
    };
    source.addEventListener("gone", () => {
      stop();
      onGone();
    });
    source.onerror = () => {
      disconnect();
      startPatience();
      // Longer after each failure, and not equally long on all phones in the room.
      const longest = Math.min(500 * 2 ** failures++, LONGEST_PAUSE_MS);
      retryTimer = setTimeout(connect, longest * (0.5 + Math.random() / 2));
    };
  }

  /** The page was hidden or shown, the network has changed, or it was quiet for too long. */
  function check(): void {
    if (document.visibilityState !== "visible") {
      pause();
      return;
    }
    if (status === "live" && Date.now() - heardAt > SILENCE_MS) setStatus("checking");
    failures = 0;
    connect();
  }

  // Compares clock times, because timers stand still while a computer is asleep.
  const watchdog = setInterval(() => {
    if (isQuiet()) check();
  }, 1000);

  function onPageShow(event: PageTransitionEvent): void {
    if (event.persisted) check();
  }

  function stop(): void {
    pause();
    clearInterval(watchdog);
    document.removeEventListener("visibilitychange", check);
    window.removeEventListener("pageshow", onPageShow);
    window.removeEventListener("online", check);
    window.removeEventListener("offline", check);
  }

  document.addEventListener("visibilitychange", check);
  window.addEventListener("pageshow", onPageShow);
  window.addEventListener("online", check);
  // Not a reason to give up: the server may run on this very computer. A new stream will tell.
  window.addEventListener("offline", check);
  check();

  return {
    stop,
    expect: (version) => {
      setTimeout(() => {
        if (source && newest < version) connect();
      }, RESULT_MS);
    },
  };
}
