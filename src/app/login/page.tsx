import type { Metadata } from "next";
import { getClinic } from "#server/clinic.ts";
import styles from "./page.module.css";

export const metadata: Metadata = { title: "Sign in" };

const PROBLEMS: Record<string, string> = {
  wrong: "That is not the PIN. Please try again.",
  too_many: "Too many wrong PINs. Please wait five minutes.",
};

export default async function SignInPage({ searchParams }: PageProps<"/login">) {
  const { next, problem } = await searchParams;
  const message = typeof problem === "string" ? PROBLEMS[problem] : undefined;
  return (
    <main className={styles.page}>
      <h1>{getClinic().name}</h1>
      <p className="soft">This screen is for the staff.</p>
      <form method="post" action="/api/login" className={styles.form}>
        <input type="hidden" name="next" value={next} />
        <label>
          PIN
          <input
            className={`field ${styles.pin}`}
            name="pin"
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            required
            autoFocus
            aria-invalid={message !== undefined}
            aria-describedby={message && "problem"}
          />
        </label>
        {message && (
          <p id="problem" className="problem" role="alert">
            {message}
          </p>
        )}
        <button className="button primary">Sign in</button>
      </form>
    </main>
  );
}
