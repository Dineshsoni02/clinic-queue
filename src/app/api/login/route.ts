import { cookies } from "next/headers";
import { getPool } from "#server/database.ts";
import { checkPin } from "#server/pin.ts";
import { goTo, pathInside, SESSION_COOKIE, SESSION_MS, signSession } from "#server/session.ts";
import { getSettings } from "#server/settings.ts";

/** The form of the PIN page posts to this address. */
export async function POST(request: Request): Promise<Response> {
  const form = await request.formData();
  const pin = form.get("pin");
  const next = pathInside(form.get("next"));

  const result = await checkPin(getPool(), typeof pin === "string" ? pin : "", getSettings());
  if (result !== "right") {
    return goTo(`/login?${new URLSearchParams({ next, problem: result }).toString()}`);
  }

  const until = Date.now() + SESSION_MS;
  (await cookies()).set(SESSION_COOKIE, signSession(until, getSettings()), {
    expires: until,
    httpOnly: true,
    // Other sites cannot send actions in the name of someone who is signed in here.
    sameSite: "lax",
    secure: request.headers.get("x-forwarded-proto") === "https",
  });
  return goTo(next);
}
