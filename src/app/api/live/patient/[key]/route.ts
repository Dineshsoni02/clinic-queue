import { getClinic } from "#server/clinic.ts";
import { liveResponse } from "#server/live.ts";
import { patientView } from "#server/views.ts";

export async function GET(
  request: Request,
  { params }: RouteContext<"/api/live/patient/[key]">,
): Promise<Response> {
  const { key } = await params;
  return liveResponse(request, (day) => patientView(day, getClinic(), key));
}
