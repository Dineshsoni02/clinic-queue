import { useRef, useState } from "react";
import { createAction, send, type SendResult } from "#screens/send.ts";
import { useReady } from "#screens/use-ready.ts";
import type { Action, Command } from "#server/act.ts";

type Refused = Extract<SendResult, { ok: false }>["refused"];

const MESSAGES: Record<Refused, string> = {
  no_answer: "The server does not answer. You can safely try again.",
  signed_out: "Please sign in again.",
  invalid: "Please check what you have entered.",
  changed_meanwhile: "Someone else was faster. The screen now shows the current state.",
  nobody_waiting: "Nobody is waiting.",
  on_break: "The doctor is on a break.",
  not_on_break: "The break is already over.",
  not_waiting: "This patient is not waiting any more.",
  not_in_queue: "This patient is not in the queue any more.",
  already_so: "Someone else has already done that.",
  already_in_queue: "This patient is already in the queue.",
  unknown_number: "This number does not exist today.",
  unknown_doctor: "This doctor is not in the clinic file.",
  number_taken: "That did not work. Please try again.",
  id_used_before: "That did not work. Please try again.",
};

type Actions = {
  /** Sends a command. Returns the result if it was accepted. */
  run: (command: Command) => Promise<Extract<SendResult, { ok: true }> | null>;
  /** An action is on its way. */
  pending: boolean;
  /** The buttons have to wait: an action is on its way, or the page does not work yet. */
  blocked: boolean;
  problem: string | null;
};

/** `onDone` gets the version that contains the change. */
export function useActions(onDone: (version: number) => void): Actions {
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const ready = useReady();
  const unanswered = useRef<Action | null>(null);

  async function run(command: Command) {
    setPending(true);
    setProblem(null);
    // Pressing the button again after "no answer" repeats the old action. A new one could put the
    // same patient into the queue twice, because the old one may have arrived after all.
    const before = unanswered.current;
    const isRepeated = JSON.stringify(before?.command) === JSON.stringify(command);
    const action = before && isRepeated ? before : createAction(command);
    const result = await send(action);
    unanswered.current = !result.ok && result.refused === "no_answer" ? action : null;
    setPending(false);
    if (!result.ok) {
      // The page then asks for the PIN.
      if (result.refused === "signed_out") window.location.reload();
      setProblem(MESSAGES[result.refused]);
      return null;
    }
    onDone(result.version);
    return result;
  }

  return { run, pending, blocked: pending || !ready, problem };
}
