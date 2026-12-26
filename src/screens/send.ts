import type { Action, ActResult, Command } from "#server/act.ts";

/** What the server answers to an action, before or after it has looked at the queue. */
export type Answer = ActResult | { ok: false; refused: "signed_out" | "invalid" };
export type SendResult = Answer | { ok: false; refused: "no_answer" };

const PAUSES_MS = [0, 500, 1000, 2000, 4000];

export function createAction(command: Command): Action {
  return { id: createId(), command };
}

/**
 * Sends an action and repeats it when no answer comes. That is safe, because all attempts carry the
 * same id: if the first one did arrive and only its answer was lost, the server counts it once.
 */
export async function send(action: Action): Promise<SendResult> {
  for (const pause of PAUSES_MS) {
    await new Promise((resolve) => setTimeout(resolve, pause));
    const response = await fetch("/api/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(action),
      signal: AbortSignal.timeout(5000),
    }).catch(() => null);
    if (response && response.status < 500) return (await response.json()) as Answer;
  }
  return { ok: false, refused: "no_answer" };
}

/** `crypto.randomUUID` only exists on https pages, and a clinic may run this on plain http. */
function createId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"));
  hex[6] = `4${hex[6]?.slice(1)}`;
  hex[8] = `a${hex[8]?.slice(1)}`;
  const part = (from: number, to: number) => hex.slice(from, to).join("");
  return [part(0, 4), part(4, 6), part(6, 8), part(8, 10), part(10, 16)].join("-");
}
