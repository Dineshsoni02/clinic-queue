import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Patient } from "#screens/patient.tsx";
import { getClinic } from "#server/clinic.ts";
import { loadDay } from "#server/live.ts";
import { patientView } from "#server/views.ts";

export const metadata: Metadata = { title: "Your place in the queue" };

export default async function PatientPage({ params }: PageProps<"/p/[key]">) {
  const { key } = await params;
  const clinic = getClinic();
  const first = patientView(await loadDay(), clinic, key);
  if (!first) notFound();
  return <Patient linkKey={key} clinic={clinic.name} timeZone={clinic.timeZone} first={first} />;
}
