import { LinkEnded } from "#screens/patient.tsx";
import { getClinic } from "#server/clinic.ts";

export default function LinkNotFound() {
  return <LinkEnded clinic={getClinic().name} />;
}
