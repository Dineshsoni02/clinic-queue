"use client";

import styles from "./page.module.css";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className={styles.page}>
      <h1>The queue cannot be shown right now</h1>
      <p style={{ margin: "12px 0 24px" }}>
        The server has no connection to its data. Your place in the queue is not lost. If this does
        not go away, please ask at the reception.
      </p>
      <button className="button primary" onClick={reset}>
        Try again
      </button>
    </main>
  );
}
