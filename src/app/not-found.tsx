import styles from "./page.module.css";

export default function NotFoundPage() {
  return (
    <main className={styles.page}>
      <h1>This page does not exist</h1>
      <p className="soft">Please check the address.</p>
    </main>
  );
}
