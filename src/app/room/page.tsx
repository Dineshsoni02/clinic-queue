import type { Metadata } from "next";
import { Room } from "#screens/room.tsx";
import { getClinic } from "#server/clinic.ts";
import { loadDay } from "#server/live.ts";
import { roomView } from "#server/views.ts";

export const metadata: Metadata = { title: "Waiting room" };

/** Without a PIN, so that a screen on the wall comes back by itself after a power cut. */
export default async function RoomPage() {
  const clinic = getClinic();
  const first = roomView(await loadDay(), clinic);
  return <Room clinic={clinic.name} timeZone={clinic.timeZone} first={first} />;
}
