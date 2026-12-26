"use client";

import { absenceText } from "#screens/texts.ts";
import { Token } from "#screens/token.tsx";
import { useLive } from "#screens/use-live.ts";
import type { PatientView } from "#server/views.ts";
import { MINUTE, showClock } from "#time.ts";
import styles from "./patient.module.css";

type Props = { linkKey: string; clinic: string; timeZone: string; first: PatientView };

/** What a patient sees on the phone. No name, not even the own one. */
export function Patient({ linkKey, clinic, timeZone, first }: Props) {
  const { state, status, gone } = useLive(`/api/live/patient/${linkKey}`, first);
  const { turn } = state;
  const isCurrent = status === "live" && !gone;

  if (gone) return <LinkEnded clinic={clinic} />;

  return (
    <main className={styles.page} data-called={isCurrent && turn.state === "called"}>
      <p className={styles.clinic}>{clinic}</p>
      <section className={styles.ticket}>
        <h1>
          Your number
          <span className={styles.number}>
            <Token number={state.number} />
          </span>
        </h1>
        <div>
          <p>{state.doctor}</p>
          <p>Room {state.room}</p>
          {isCurrent && state.absence && <p>{absenceText(state.absence, state.now, timeZone)}</p>}
        </div>
      </section>
      <section className={styles.message} role="status">
        {status === "live" && <Turn view={state} timeZone={timeZone} />}
        {status === "checking" && <h2>One moment, checking the queue …</h2>}
        {status === "lost" && <LastKnown view={state} timeZone={timeZone} />}
      </section>
      {isCurrent && turn.state === "waiting" && (
        <dl className={styles.facts}>
          <dt>With the doctor now</dt>
          <dd>
            <Token number={state.current} tone="now" />
          </dd>
          <dt>Updated</dt>
          <dd>{showClock(state.now, timeZone)}</dd>
        </dl>
      )}
    </main>
  );
}

export function LinkEnded({ clinic }: { clinic: string }) {
  return (
    <main className={styles.page}>
      <p className={styles.clinic}>{clinic}</p>
      <section className={styles.message}>
        <h2>This link does not work any more</h2>
        <p>A link is only valid on the day of the visit. Please ask at the reception.</p>
      </section>
    </main>
  );
}

function whoIsAhead(ahead: number): string {
  if (ahead === 0) return "You are next";
  return ahead === 1 ? "1 person is ahead of you" : `${ahead} people are ahead of you`;
}

function Turn({ view, timeZone }: { view: PatientView; timeZone: string }) {
  const { turn } = view;
  switch (turn.state) {
    case "waiting":
      return (
        <>
          <h2>{whoIsAhead(turn.ahead)}</h2>
          <p className={styles.time}>
            {turn.from <= view.now ? (
              <>
                We will probably call you before <strong>{showClock(turn.to, timeZone)}</strong>.
              </>
            ) : (
              <>
                We expect to call you between <strong>{showClock(turn.from, timeZone)}</strong> and{" "}
                <strong>{showClock(turn.to, timeZone)}</strong>.
              </>
            )}
          </p>
          <p className="soft">
            This is an estimate that moves with the queue. Some patients are called earlier or
            later.
          </p>
          <div className={styles.advice} data-act={turn.comeIn}>
            {turn.comeIn ? (
              <>
                <strong>Come to the waiting room now</strong>
                <p>Please stay there until your number is called.</p>
              </>
            ) : (
              <>
                <p>
                  {turn.backAt - view.now < 10 * MINUTE ? "Please stay close." : "You can go out."}
                </p>
                <strong>Be back by {showClock(turn.backAt, timeZone)}</strong>
                <p>This page cannot ring. Look at it again before then.</p>
              </>
            )}
          </div>
        </>
      );
    case "called":
      return (
        <>
          <p className={styles.go}>It is your turn. Go to room {view.room} now.</p>
          <p>{view.doctor} is waiting for you.</p>
        </>
      );
    case "not_there":
      return (
        <>
          <h2>We could not find you</h2>
          <div className={styles.advice} data-act="true">
            <strong>Please go to the reception</strong>
            <p>They put you back in the queue, right behind the next patient.</p>
          </div>
        </>
      );
    case "done":
      return (
        <>
          <h2>Your visit is finished</h2>
          <p>
            You can close this page. If the doctor wants to see you again today, the reception can
            put you back in the queue with the same number.
          </p>
        </>
      );
  }
}

/** Without a connection, only the past is certain. */
function LastKnown({ view, timeZone }: { view: PatientView; timeZone: string }) {
  const clock = (time: number) => showClock(time, timeZone);
  return (
    <>
      <h2>No connection</h2>
      <p className={styles.time}>
        At {clock(view.now)}, {wasTrue(view, clock)}
      </p>
      <p>
        That may have changed. This page keeps trying to connect. If you are not sure, come back to
        the waiting room.
      </p>
    </>
  );
}

function wasTrue({ turn, room }: PatientView, clock: (time: number) => string): string {
  switch (turn.state) {
    case "waiting": {
      const { ahead, from, to } = turn;
      const others = ahead === 1 ? "1 person was" : `${ahead} people were`;
      const place = ahead === 0 ? "you were next" : `${others} ahead of you`;
      return `${place}, and we expected to call you between ${clock(from)} and ${clock(to)}.`;
    }
    case "called":
      return `it was your turn in room ${room}.`;
    case "not_there":
      return "you had missed your call.";
    case "done":
      return "your visit was finished.";
  }
}
