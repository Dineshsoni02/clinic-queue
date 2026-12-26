"use client";

import { useEffect, useState } from "react";
import { StaffPage, type ClinicInfo } from "#screens/staff-page.tsx";
import { absenceText, minutesSince } from "#screens/texts.ts";
import { Token } from "#screens/token.tsx";
import { useActions } from "#screens/use-actions.ts";
import { useLive } from "#screens/use-live.ts";
import type { Command } from "#server/act.ts";
import type { DoctorQueue, DoctorView } from "#server/views.ts";
import styles from "./doctor.module.css";

const BREAKS = [10, 20, 30, 60];

type Props = { clinic: ClinicInfo; first: DoctorView };

export function Doctor({ clinic, first }: Props) {
  const live = useLive(`/api/live/doctor/${first.queue.id}`, first);
  const { run, blocked, problem } = useActions(live.expect);
  const { queue, now } = live.state;
  const { id, current, waiting, absence } = queue;
  const after = current?.number ?? null;
  const settled = useSettled(after);
  const { label, command } = mainAction(queue);
  const canPress = !blocked && settled && command !== null;

  return (
    <StaffPage clinic={clinic} live={live}>
      <main className={styles.page}>
        <div className={styles.main}>
          <h1>
            {queue.name}, room {queue.room}
          </h1>
          <section className={styles.now} role="status">
            {current ? (
              <>
                <h2 className="visually-hidden">With you now</h2>
                <div className={styles.person}>
                  <span className={styles.number}>
                    <Token number={current.number} tone="now" />
                  </span>
                  <p className={styles.name}>{current.name}</p>
                </div>
                <p className="soft">
                  Called {minutesSince(current.since, now)} ago{current.urgent && ", urgent"}
                </p>
              </>
            ) : (
              <p className={styles.name}>
                {absence ? absenceText(absence, now, clinic.timeZone) : "Nobody is with you"}
              </p>
            )}
          </section>
          <button
            className={`button primary ${styles.next}`}
            // Not "disabled", because that would take the keyboard focus away after every patient.
            aria-disabled={!canPress}
            // The pause after each patient is not shown, because the button would flicker.
            data-idle={blocked || command === null}
            onClick={() => {
              if (canPress) void run(command);
            }}
          >
            {label}
          </button>
          {problem && (
            <p className="problem" role="alert">
              {problem}
            </p>
          )}
          {absence?.kind !== "break" && (
            <div className={styles.more}>
              <button
                className="button"
                disabled={!current || blocked}
                onClick={() => {
                  if (current) void run({ type: "not_there", number: current.number });
                }}
              >
                Patient is not there
              </button>
              <fieldset className={styles.break} disabled={blocked}>
                <legend>{current ? "Finish and take a break of" : "Take a break of"}</legend>
                {BREAKS.map((minutes) => (
                  <button
                    key={minutes}
                    className="button"
                    onClick={() => {
                      void run({ type: "break_started", doctor: id, after, minutes });
                    }}
                  >
                    {minutes} min
                  </button>
                ))}
              </fieldset>
            </div>
          )}
        </div>
        <section>
          <h2>{waiting.length === 0 ? "Nobody is waiting" : `Waiting: ${waiting.length}`}</h2>
          {waiting.length > 0 && (
            <ol className={styles.list}>
              {waiting.map((person) => (
                <li key={person.number}>
                  <Token number={person.number} tone={person.urgent ? "urgent" : "plain"} />
                  <span>
                    {person.name}
                    {person.urgent && <strong className={styles.urgent}>Urgent</strong>}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </main>
    </StaffPage>
  );
}

/** The one thing the large button does at the moment. */
function mainAction({ id, current, waiting, absence }: DoctorQueue): {
  label: string;
  command: Command | null;
} {
  if (absence?.kind === "break") {
    return { label: "I am back", command: { type: "break_ended", doctor: id } };
  }
  const [next] = waiting;
  if (!current && !next) return { label: "Nobody is waiting", command: null };
  const command: Command = { type: "next", doctor: id, after: current?.number ?? null };
  if (!next) return { label: "Finish this visit", command };
  const person = `${next.number} ${next.name}`;
  return { label: current ? `Next patient: ${person}` : `Call ${person}`, command };
}

/**
 * False for a second after `value` has changed. The second click of a double click comes when the
 * next patient is already on the screen, and must not call the one after that.
 */
function useSettled(value: number | null): boolean {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(value);
    }, 1000);
    return () => {
      clearTimeout(timer);
    };
  }, [value]);
  return settled === value;
}
