import { getClinic } from "#server/clinic.ts";
import { liveResponse } from "#server/live.ts";
import { roomView } from "#server/views.ts";

/** Open to everyone: it only holds the numbers that hang on the wall anyway. */
export function GET(request: Request): Response {
  return liveResponse(request, (day) => roomView(day, getClinic()));
}
