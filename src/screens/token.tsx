import styles from "./token.module.css";

type Props = {
  number: number | null;
  /** `now` is with the doctor, `urgent` goes first. */
  tone?: "now" | "urgent" | "plain";
};

/** A patient's number. It looks the same on the wall, at the reception and on the phone. */
export function Token({ number, tone = "plain" }: Props) {
  return (
    <span className={styles.token} data-tone={number === null ? "empty" : tone}>
      {number ?? "–"}
    </span>
  );
}
