import type { Metadata } from "next";
import { Reception } from "#screens/reception.tsx";
import { getClinic } from "#server/clinic.ts";
import { loadDay } from "#server/live.ts";
import { requireStaff } from "#server/session.ts";
import { getSettings } from "#server/settings.ts";
import { receptionView } from "#server/views.ts";

export const metadata: Metadata = { title: "Reception" };

export default async function ReceptionPage() {
  await requireStaff("/reception");
  const clinic = getClinic();
  return (
    <Reception
      clinic={clinic}
      publicUrl={getSettings().PUBLIC_URL ?? null}
      first={receptionView(await loadDay(), clinic)}
    />
  );
}
