import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Doctor } from "#screens/doctor.tsx";
import { getClinic } from "#server/clinic.ts";
import { loadDay } from "#server/live.ts";
import { requireStaff } from "#server/session.ts";
import { doctorView } from "#server/views.ts";

type Props = PageProps<"/doctor/[id]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: getClinic().doctors.find((doctor) => doctor.id === id)?.name ?? "Doctor" };
}

export default async function DoctorPage({ params }: Props) {
  const { id } = await params;
  await requireStaff(`/doctor/${id}`);
  const clinic = getClinic();
  const first = doctorView(await loadDay(), clinic, id);
  if (!first) notFound();
  return <Doctor key={id} clinic={clinic} first={first} />;
}
