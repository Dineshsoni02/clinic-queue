import { useEffect, useRef } from "react";
import { QrCode } from "#screens/qr-code.tsx";
import { shortRange } from "#screens/texts.ts";
import { Token } from "#screens/token.tsx";
import { useActions } from "#screens/use-actions.ts";
import type { Command } from "#server/act.ts";
import type { DoctorQueue, Person } from "#server/views.ts";
import styles from "./patient-dialog.module.css";

type Props = {
  number: number;
  doctors: DoctorQueue[];
  now: number;
  timeZone: string;
  /** Where phones reach this server. Null means: where this browser reaches it. */
  publicUrl: string | null;
  onDone: (version: number) => void;
  onClose: () => void;
};

/** Everything about one patient: the number, the QR code, and what the reception can change. */
export function PatientDialog(props: Props) {
  const { number, doctors, now, timeZone, publicUrl, onDone, onClose } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const { run, blocked, problem } = useActions(onDone);
  const patient = findPatient(doctors, number, now, timeZone);

  useEffect(() => {
    dialog.current?.showModal();
    closeButton.current?.focus();
  }, []);

  async function change(command: Command): Promise<void> {
    // The button that was pressed is about to disappear, and the focus must not get lost with it.
    if (await run(command)) closeButton.current?.focus();
  }

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby="patient"
      onClose={onClose}
      onClick={(event) => {
        // A click next to the dialog hits the dialog element itself, not its content.
        if (event.target === dialog.current) dialog.current.close();
      }}
    >
      <div className={styles.content}>
        <div className={styles.facts}>
          <h2 id="patient" className={styles.name}>
            <span className="visually-hidden">Number {number}, </span>
            {patient?.person.name ?? "One moment …"}
          </h2>
          <span className={styles.number} aria-hidden>
            <Token number={number} tone={patient?.person.urgent ? "urgent" : "plain"} />
          </span>
          {patient && (
            <>
              <p>
                {patient.doctor}
                {patient.person.urgent && ", urgent"}
              </p>
              <p role="status">{patient.text}</p>
              <div className={styles.actions}>
                {patient.commands.map(({ label, command }) => (
                  <button
                    key={label}
                    className="button"
                    disabled={blocked}
                    onClick={() => void change(command)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </>
          )}
          {problem && (
            <p className="problem" role="alert">
              {problem}
            </p>
          )}
        </div>
        <div className={styles.link}>
          {patient && <PrivateLink url={`${publicUrl ?? location.origin}${patient.person.path}`} />}
        </div>
        <button
          ref={closeButton}
          className={`button primary ${styles.close}`}
          onClick={() => dialog.current?.close()}
        >
          Done
        </button>
      </div>
    </dialog>
  );
}

function PrivateLink({ url }: { url: string }) {
  const isOnlyHere = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(new URL(url).hostname);
  return (
    <>
      <QrCode text={url} label="QR code with the private link of this patient" />
      {isOnlyHere ? (
        <p>
          Phones cannot open this code, because it leads to “localhost”. Set <code>PUBLIC_URL</code>{" "}
          to the address of this computer in the network.
        </p>
      ) : (
        <p>Scan it with the patient’s phone. The link is private and works until midnight.</p>
      )}
      <a href={url} target="_blank" rel="noreferrer">
        Open the patient’s page
      </a>
    </>
  );
}

type Patient = {
  person: Person;
  doctor: string;
  text: string;
  commands: { label: string; command: Command }[];
};

function findPatient(
  doctors: DoctorQueue[],
  number: number,
  now: number,
  timeZone: string,
): Patient | null {
  const isIt = (person: Person) => person.number === number;
  const notThere = { label: "Not there", command: { type: "not_there", number } } as const;
  const putBack = {
    label: "Put back in the queue",
    command: { type: "put_back", number },
  } as const;

  for (const { name: doctor, current, waiting, notThere: missing, seen } of doctors) {
    const ahead = waiting.findIndex(isIt);
    const next = waiting[ahead];
    if (next) {
      const { from, to, urgent } = next;
      return {
        person: next,
        doctor,
        text: `${ahead === 0 ? "Next" : `${ahead} waiting before`}, expected ${shortRange(from, to, now, timeZone)}`,
        commands: [
          {
            label: urgent ? "Not urgent any more" : "Mark as urgent",
            command: { type: "urgency_changed", number, urgent: !urgent },
          },
          notThere,
        ],
      };
    }
    if (current && isIt(current)) {
      return { person: current, doctor, text: "With the doctor now", commands: [notThere] };
    }
    const absent = missing.find(isIt);
    if (absent) {
      return {
        person: absent,
        doctor,
        text: "Was not there",
        commands: [putBack],
      };
    }
    const done = seen.find(isIt);
    if (done) {
      return { person: done, doctor, text: "Has been with the doctor", commands: [putBack] };
    }
  }
  return null;
}
