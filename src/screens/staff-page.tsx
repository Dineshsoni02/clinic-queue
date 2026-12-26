"use client";

import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import type { LinkStatus } from "#screens/live-connection.ts";
import { showClock } from "#time.ts";
import styles from "./staff-page.module.css";

export type ClinicInfo = {
  name: string;
  timeZone: string;
  doctors: { id: string; name: string }[];
};

type Props = {
  clinic: ClinicInfo;
  live: { status: LinkStatus; gone: boolean; state: { now: number } };
  children: ReactNode;
};

/** The frame of the reception and doctor screens. */
export function StaffPage({ clinic, live, children }: Props) {
  const path = usePathname();

  useEffect(() => {
    // The session has ended. After a reload, the page asks for the PIN.
    if (live.gone) window.location.reload();
  }, [live.gone]);

  return (
    <>
      <header className={styles.header}>
        <span className={styles.clinic}>{clinic.name}</span>
        <nav className={styles.nav} aria-label="Screens">
          <a href="/reception" aria-current={path === "/reception" ? "page" : undefined}>
            Reception
          </a>
          {clinic.doctors.map(({ id, name }) => (
            <a
              key={id}
              href={`/doctor/${id}`}
              aria-current={path === `/doctor/${id}` ? "page" : undefined}
            >
              {name}
            </a>
          ))}
          <a href="/room">Waiting room</a>
        </nav>
        <form method="post" action="/api/logout">
          <button className="button">Sign out</button>
        </form>
      </header>
      {live.status === "live" ? null : (
        <p className={styles.lost} role="status">
          No connection since {showClock(live.state.now, clinic.timeZone)}. What you see may be old.
        </p>
      )}
      {children}
    </>
  );
}
