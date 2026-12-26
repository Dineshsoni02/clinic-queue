"use client";

import { absenceText } from "#screens/texts.ts";
import { Token } from "#screens/token.tsx";
import { useLive } from "#screens/use-live.ts";
import type { RoomDoctor, RoomView } from "#server/views.ts";
import { showClock } from "#time.ts";
import styles from "./room.module.css";

type Props = { clinic: string; timeZone: string; first: RoomView };

/** The screen on the wall of the waiting room. Numbers only. */
export function Room({ clinic, timeZone, first }: Props) {
  const { state, status } = useLive("/api/live/room", first);
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1>{clinic}</h1>
        {status === "live" && <p className={styles.clock}>{showClock(state.now, timeZone)}</p>}
      </header>
      {status === "live" ? (
        <ul className={styles.doctors}>
          {state.doctors.map((doctor) => (
            <li key={doctor.id} className={styles.doctor}>
              <h2>
                Room {doctor.room} <span>{doctor.name}</span>
              </h2>
              <Current doctor={doctor} now={state.now} timeZone={timeZone} />
              <p className={styles.next}>
                {doctor.next.length > 0 ? "Next" : "Nobody is waiting"}
                {doctor.next.map((number) => (
                  <Token key={number} number={number} />
                ))}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        // Old numbers on the wall would send people to the wrong door or make them miss their call.
        <p className={styles.lost} role="status">
          This screen has no connection. Please listen for your number, or ask at the reception.
        </p>
      )}
    </main>
  );
}

function Current({ doctor, now, timeZone }: { doctor: RoomDoctor; now: number; timeZone: string }) {
  if (doctor.current !== null) {
    // The key restarts the short flashing when the next number is called.
    return (
      <div key={doctor.current} className={styles.now} data-empty="false">
        {doctor.current}
      </div>
    );
  }
  return (
    <div className={styles.now} data-empty="true">
      <p>
        {doctor.absence
          ? absenceText(doctor.absence, now, timeZone)
          : "The next number comes in a moment"}
      </p>
    </div>
  );
}
