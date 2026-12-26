import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSettings, type Settings } from "#server/settings.ts";

export const SESSION_COOKIE = "staff";
export const SESSION_MS = 12 * 60 * 60_000;

type Secrets = Pick<Settings, "SESSION_SECRET" | "STAFF_PIN">;

/** The cookie says until when it is valid. The signature proves that this server wrote it. */
export function signSession(until: number, secrets: Secrets): string {
  return `${until}.${signatureOf(until, secrets)}`;
}

/** Until when the session is valid, or null if it is not. */
export function readSession(
  cookie: string | undefined,
  secrets: Secrets,
  now: number,
): number | null {
  const [until, signature] = cookie?.split(".") ?? [];
  if (!until || !signature || !(Number(until) > now)) return null;
  return isEqual(signature, signatureOf(Number(until), secrets), secrets) ? Number(until) : null;
}

/** Compares in constant time, so that the duration does not give away how much was right. */
export function isEqual(a: string, b: string, { SESSION_SECRET }: Secrets): boolean {
  const digest = (text: string) => createHmac("sha256", SESSION_SECRET).update(text).digest();
  return timingSafeEqual(digest(a), digest(b));
}

/** The PIN is part of the signature, so a new PIN ends all sessions. */
function signatureOf(until: number, { SESSION_SECRET, STAFF_PIN }: Secrets): string {
  return createHmac("sha256", SESSION_SECRET).update(`${STAFF_PIN}:${until}`).digest("base64url");
}

/** For route handlers: until when this visitor is signed in, or null. */
export async function staffUntil(): Promise<number | null> {
  const store = await cookies();
  return readSession(store.get(SESSION_COOKIE)?.value, getSettings(), Date.now());
}

/** For pages: sends everyone who is not signed in to the PIN page. */
export async function requireStaff(path: string): Promise<void> {
  if ((await staffUntil()) === null) redirect(`/login?next=${encodeURIComponent(path)}`);
}

/** Never leads to another site, whatever the address of the PIN page said. */
export function pathInside(next: unknown): string {
  return typeof next === "string" && /^\/(?![/\\])/.test(next) ? next : "/reception";
}

/** The answer to a form. The path stays relative, because the server does not know its own name. */
export function goTo(path: string): Response {
  return new Response(null, { status: 303, headers: { Location: path } });
}
