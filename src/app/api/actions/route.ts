import type { Answer } from "#screens/send.ts";
import { act, actionSchema } from "#server/act.ts";
import { getClinic } from "#server/clinic.ts";
import { getPool } from "#server/database.ts";
import { staffUntil } from "#server/session.ts";

export async function POST(request: Request): Promise<Response> {
  if ((await staffUntil()) === null) return answer(401, { ok: false, refused: "signed_out" });
  // A browser asks us first before it lets another site send JSON, and we do not answer that.
  const isJson = request.headers.get("content-type") === "application/json";
  const action = actionSchema.safeParse(isJson ? await request.json().catch(() => null) : null);
  if (!action.success) return answer(400, { ok: false, refused: "invalid" });
  const result = await act(getPool(), getClinic(), action.data);
  return answer(result.ok ? 200 : 409, result);
}

function answer(status: number, body: Answer): Response {
  return Response.json(body, { status });
}
