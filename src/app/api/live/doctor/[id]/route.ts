import { getClinic } from "#server/clinic.ts";
import { goneResponse, liveResponse } from "#server/live.ts";
import { staffUntil } from "#server/session.ts";
import { doctorView } from "#server/views.ts";

export async function GET(
  request: Request,
  { params }: RouteContext<"/api/live/doctor/[id]">,
): Promise<Response> {
  const { id } = await params;
  const until = await staffUntil();
  if (until === null) return goneResponse();
  return liveResponse(request, (day) =>
    day.now < until ? doctorView(day, getClinic(), id) : null,
  );
}
