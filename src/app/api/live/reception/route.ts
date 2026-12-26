import { getClinic } from "#server/clinic.ts";
import { goneResponse, liveResponse } from "#server/live.ts";
import { staffUntil } from "#server/session.ts";
import { receptionView } from "#server/views.ts";

export async function GET(request: Request): Promise<Response> {
  const until = await staffUntil();
  if (until === null) return goneResponse();
  return liveResponse(request, (day) => (day.now < until ? receptionView(day, getClinic()) : null));
}
