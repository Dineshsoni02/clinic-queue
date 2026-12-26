"use client";

import { useState, type ReactNode } from "react";
import { AddPatient } from "#screens/add-patient.tsx";
import { PatientDialog } from "#screens/patient-dialog.tsx";
import { StaffPage, type ClinicInfo } from "#screens/staff-page.tsx";
import { absenceText, minutesSince, shortRange } from "#screens/texts.ts";
import { Token } from "#screens/token.tsx";
import { useLive } from "#screens/use-live.ts";
import { useReady } from "#screens/use-ready.ts";
import type { DoctorQueue, Person, ReceptionView } from "#server/views.ts";
import styles from "./reception.module.css";

type Props = { clinic: ClinicInfo; publicUrl: string | null; first: ReceptionView };

export function Reception({ clinic, publicUrl, first }: Props) {
  const live = useLive("/api/live/reception", first);
  const [open, setOpen] = useState<number | null>(null);
  const { doctors, now } = live.state;
  const { timeZone } = clinic;

  return (
    <StaffPage clinic={clinic} live={live}>
      <main className={styles.page}>
        <h1 className="visually-hidden">Reception</h1>
        <div className={styles.form}>
          <AddPatient
            doctors={doctors}
            now={now}
            timeZone={timeZone}
            onDone={live.expect}
            onAdded={setOpen}
          />
        </div>
        <div className={styles.doctors}>
          {doctors.map((queue) => (
            <Queue key={queue.id} queue={queue} now={now} timeZone={timeZone} onOpen={setOpen} />
          ))}
        </div>
      </main>
      {open !== null && (
        <PatientDialog
          key={open}
          number={open}
          doctors={doctors}
          now={now}
          timeZone={timeZone}
          publicUrl={publicUrl}
          onDone={live.expect}
          onClose={() => {
            setOpen(null);
          }}
        />
      )}
    </StaffPage>
  );
}

type QueueProps = {
  queue: DoctorQueue;
  now: number;
  timeZone: string;
  onOpen: (number: number) => void;
};

function Queue({ queue, now, timeZone, onOpen }: QueueProps) {
  const { name, room, absence, current, waiting, notThere, seen } = queue;
  return (
    <section className={styles.doctor} aria-label={name}>
      <div>
        <h2>{name}</h2>
        <p className="soft">Room {room}</p>
      </div>
      <div className={styles.now}>
        {current ? (
          <Row person={current} tone="now" onOpen={onOpen}>
            {minutesSince(current.since, now)}
          </Row>
        ) : (
          <p>{absence ? absenceText(absence, now, timeZone) : "Nobody is with the doctor"}</p>
        )}
      </div>
      <div>
        <h3>{waiting.length === 0 ? "Nobody is waiting" : `Waiting: ${waiting.length}`}</h3>
        {waiting.length > 0 && (
          <ol className={styles.list}>
            {waiting.map((person) => (
              <li key={person.number}>
                <Row person={person} onOpen={onOpen}>
                  {shortRange(person.from, person.to, now, timeZone)}
                </Row>
              </li>
            ))}
          </ol>
        )}
      </div>
      {notThere.length > 0 && (
        <div>
          <h3>Not there: {notThere.length}</h3>
          <People people={notThere} onOpen={onOpen} />
        </div>
      )}
      {seen.length > 0 && (
        <details className={styles.seen}>
          <summary>Seen today: {seen.length}</summary>
          <People people={seen} onOpen={onOpen} />
        </details>
      )}
    </section>
  );
}

function People({ people, onOpen }: { people: Person[]; onOpen: QueueProps["onOpen"] }) {
  return (
    <ul className={styles.list}>
      {people.map((person) => (
        <li key={person.number}>
          <Row person={person} onOpen={onOpen} />
        </li>
      ))}
    </ul>
  );
}

type RowProps = {
  person: Person;
  tone?: "now";
  onOpen: QueueProps["onOpen"];
  children?: ReactNode;
};

function Row({ person, tone, onOpen, children }: RowProps) {
  const ready = useReady();
  return (
    <button
      className={styles.row}
      disabled={!ready}
      onClick={() => {
        onOpen(person.number);
      }}
    >
      <span className={styles.number}>
        <Token number={person.number} tone={tone ?? (person.urgent ? "urgent" : "plain")} />
      </span>
      <span className={styles.name}>
        {person.name}
        {person.urgent && <strong className={styles.urgent}>Urgent</strong>}
      </span>
      <span className={styles.time}>{children}</span>
    </button>
  );
}
