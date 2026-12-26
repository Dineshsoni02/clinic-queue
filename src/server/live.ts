import { getClinic } from "#server/clinic.ts";
import { getPool } from "#server/database.ts";
import { createDayLoader, type Day } from "#server/day.ts";
import { Feed } from "#server/feed.ts";
import { listenForChanges } from "#server/listener.ts";
import { getSettings } from "#server/settings.ts";

/**
 * How often everyone gets the state without any change: the expected times move with the clock, the
 * screens can tell a dead connection from a quiet one, and a lost notification does no harm.
 */
const REFRESH_MS = 15_000;

/** How long this process may take to stop. If an answer gets lost, the screen asks again. */
const STOP_MS = 3000;

type Live = { loadDay: () => Promise<Day>; feed: Feed };

/** Next.js may load this module more than once in a process, but one database listener is enough. */
const shared = globalThis as typeof globalThis & { clinicQueueLive?: Live };

function getLive(): Live {
  if (shared.clinicQueueLive) return shared.clinicQueueLive;
  const loadDay = createDayLoader(getPool(), getClinic());
  const feed = new Feed(loadDay);
  listenForChanges(getSettings().DATABASE_URL, () => {
    feed.refresh();
  });
  setInterval(() => {
    feed.refresh();
  }, REFRESH_MS).unref();
  // The server finishes all answers before it stops, but a stream has no end of its own. The
  // screens connect to the next process by themselves.
  for (const signal of ["SIGTERM", "SIGINT"]) {
    process.once(signal, () => {
      feed.close();
      // Two things can still hold it up: a connection that a browser has opened in advance and never
      // used, and a screen that has connected just now.
      setTimeout(() => process.exit(0), STOP_MS).unref();
    });
  }
  return (shared.clinicQueueLive = { loadDay, feed });
}

/** The current day, for the first picture of a page. */
export function loadDay(): Promise<Day> {
  return getLive().loadDay();
}

const HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  // "no-transform" keeps compression from holding back events, the last one does so for nginx.
  "Cache-Control": "no-store, no-transform",
  "X-Accel-Buffering": "no",
  // A connection that stays open after the end of the stream would also keep the server from stopping.
  Connection: "close",
};

const encoder = new TextEncoder();
const GONE = encoder.encode("event: gone\ndata: {}\n\n");

/**
 * Answers with server-sent events. Each one holds everything the screen shows, so a screen that has
 * missed some of them only needs the last one. `view` returns null when the screen may not or can
 * not see anything any more. Then a "gone" event tells it to stop.
 */
export function liveResponse(request: Request, view: (day: Day) => object | null): Response {
  let unsent: string | null = null;
  let stop: () => void = () => undefined;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const close = () => {
        stop();
        controller.close();
      };
      stop = getLive().feed.watch((day) => {
        const content = view(day);
        if (!content) {
          controller.enqueue(GONE);
          close();
          return;
        }
        unsent = `data: ${JSON.stringify(content)}\n\n`;
        sendIfWanted(controller);
      }, close);
      request.signal.addEventListener("abort", () => {
        stop();
      });
    },
    pull(controller) {
      sendIfWanted(controller);
    },
    cancel() {
      stop();
    },
  });

  /** A phone that sleeps reads nothing. It must not find a pile of old states when it wakes up. */
  function sendIfWanted(controller: ReadableStreamDefaultController<Uint8Array>): void {
    if (unsent === null || (controller.desiredSize ?? 0) <= 0) return;
    controller.enqueue(encoder.encode(unsent));
    unsent = null;
  }

  return new Response(stream, { headers: HEADERS });
}

/** For someone who is not signed in. A plain 401 would look like a lost connection to the browser. */
export function goneResponse(): Response {
  return new Response(GONE, { headers: HEADERS });
}
