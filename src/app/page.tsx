import { getClinic } from "#server/clinic.ts";
import styles from "./page.module.css";

export default function StartPage() {
  const { name, doctors } = getClinic();
  return (
    <main className={styles.page}>
      <h1>{name}</h1>
      <p className="soft">Which screen is this?</p>
      <ul className={styles.list}>
        <li>
          <a href="/reception">
            <strong>Reception</strong>
            <span className="soft">Add patients and hand out numbers</span>
          </a>
        </li>
        {doctors.map((doctor) => (
          <li key={doctor.id}>
            <a href={`/doctor/${doctor.id}`}>
              <strong>{doctor.name}</strong>
              <span className="soft">Room {doctor.room}, call the next patient</span>
            </a>
          </li>
        ))}
        <li>
          <a href="/room">
            <strong>Waiting room</strong>
            <span className="soft">Large numbers for a screen on the wall</span>
          </a>
        </li>
      </ul>
      <p className="soft">
        Patients do not need this page. Their own link is in the QR code from the reception.
      </p>
    </main>
  );
}
