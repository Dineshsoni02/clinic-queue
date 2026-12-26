import { cookies } from "next/headers";
import { goTo, SESSION_COOKIE } from "#server/session.ts";

export async function POST(): Promise<Response> {
  (await cookies()).delete(SESSION_COOKIE);
  return goTo("/");
}
