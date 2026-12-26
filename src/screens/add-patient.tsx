import { useRef, useState } from "react";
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

/** The name first, then the doctor. Enter hands out the number. */
export function AddPatient({ doctors, now, timeZone, onDone, onAdded }: Props) {
  // With several doctors, none is chosen beforehand. A wrong one would go unnoticed.
  const noChoice = doctors.length === 1 ? (doctors[0]?.id ?? "") : "";
  const [name, setName] = useState("");
  const [doctor, setDoctor] = useState(noChoice);
  const [urgent, setUrgent] = useState(false);
  const nameField = useRef<HTMLInputElement>(null);
  const { run, pending, problem } = useActions(onDone);

  async function add(): Promise<void> {
    const result = await run({ type: "added", name, doctor, urgent });
    if (!result || result.number === null) return;
    setName("");
    setDoctor(noChoice);
    setUrgent(false);
    // The dialog with the QR code opens now. When it closes, the focus comes back to this field.
    nameField.current?.focus();
    onAdded(result.number);
  }

  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (!pending) void add();
      }}
    >
      <h2>New patient</h2>
      <label className={styles.name}>
        Name
        <input
          ref={nameField}
          className="field"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
          }}
          maxLength={60}
          autoComplete="off"
          required
          autoFocus
        />
      </label>
      <fieldset className={styles.doctors}>
        <legend>Doctor</legend>
        {doctors.map((queue) => (
          <label key={queue.id} className={styles.doctor}>
            <input
              type="radio"
              name="doctor"
              value={queue.id}
              checked={doctor === queue.id}
              onChange={() => {
                setDoctor(queue.id);
              }}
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
        <input
          type="checkbox"
          checked={urgent}
          onChange={(event) => {
            setUrgent(event.target.checked);
          }}
        />
        Urgent, goes first
      </label>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <button className="button primary" disabled={pending}>
        {pending ? "One moment …" : "Give a number"}
      </button>
    </form>
  );
}
