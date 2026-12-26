import { useRef } from "react";
import { shortRange } from "#screens/texts.ts";
import { useActions } from "#screens/use-actions.ts";
import type { DoctorQueue } from "#server/views.ts";
import styles from "./add-patient.module.css";

type Props = {
  doctors: DoctorQueue[];
  now: number;
  timeZone: string;
  onDone: (version: number) => void;
  onAdded: (number: number) => void;
};

/**
 * The name first, then the doctor. Enter hands out the number. The fields belong to the browser and
 * not to React, which would delete what someone types before the page works.
 */
export function AddPatient({ doctors, now, timeZone, onDone, onAdded }: Props) {
  const nameField = useRef<HTMLInputElement>(null);
  const { run, pending, blocked, problem } = useActions(onDone);

  async function add(form: HTMLFormElement): Promise<void> {
    // All fields are texts, and a box that is not checked is missing.
    const entered = Object.fromEntries(new FormData(form)) as Partial<Record<string, string>>;
    const { name = "", doctor = "", urgent } = entered;
    const result = await run({ type: "added", name, doctor, urgent: urgent !== undefined });
    if (!result || result.number === null) return;
    form.reset();
    // The dialog with the QR code opens now. When it closes, the focus comes back to this field.
    nameField.current?.focus();
    onAdded(result.number);
  }

  return (
    <form
      className={styles.form}
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault();
        if (!blocked) void add(event.currentTarget);
      }}
    >
      <h2>New patient</h2>
      <label className={styles.name}>
        Name
        <input ref={nameField} className="field" name="name" maxLength={60} required autoFocus />
      </label>
      <fieldset className={styles.doctors}>
        <legend>Doctor</legend>
        {doctors.map((queue) => (
          <label key={queue.id} className={styles.doctor}>
            <input
              type="radio"
              name="doctor"
              value={queue.id}
              // With several doctors, none is chosen beforehand. A wrong one would go unnoticed.
              defaultChecked={doctors.length === 1}
              required
            />
            <strong>{queue.name}</strong>
            <small>
              {queue.waiting.length} waiting, expected{" "}
              {shortRange(queue.forNew.from, queue.forNew.to, now, timeZone)}
            </small>
          </label>
        ))}
      </fieldset>
      <label className={styles.urgent}>
        <input type="checkbox" name="urgent" />
        Urgent, goes first
      </label>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <button className="button primary" disabled={blocked}>
        {pending ? "One moment …" : "Give a number"}
      </button>
    </form>
  );
}
