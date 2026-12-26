import { useState } from "react";
import { send, type SendResult } from "#screens/send.ts";
import type { Command } from "#server/act.ts";

type Refused = Extract<SendResult, { ok: false }>["refused"];

const MESSAGES: Record<Refused, string> = {
  no_answer: "The server does not answer. Look at the list before you try again.",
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
  pending: boolean;
  problem: string | null;
};

/** `onDone` gets the version that contains the change. */
export function useActions(onDone: (version: number) => void): Actions {
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function run(command: Command) {
    setPending(true);
    setProblem(null);
    const result = await send(command);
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

  return { run, pending, problem };
}
