import { describe, expect, it } from "vitest";
import { readSession, signSession } from "#server/session.ts";

const secrets = { SESSION_SECRET: "a".repeat(32), STAFF_PIN: "123456" };
const now = 1_000_000;

describe("session cookie", () => {
  const cookie = signSession(now + 5000, secrets);

  it("is valid until the time it names", () => {
    expect(readSession(cookie, secrets, now)).toBe(now + 5000);
    expect(readSession(cookie, secrets, now + 5000)).toBeNull();
  });

  it("cannot be changed or made up", () => {
    const [, signature] = cookie.split(".");
    expect(readSession(`${now + 999_999}.${signature}`, secrets, now)).toBeNull();
    for (const wrong of [undefined, "", ".", "x.y", `${now + 5000}`, `${now + 5000}.`, "NaN.abc"]) {
      expect(readSession(wrong, secrets, now)).toBeNull();
    }
  });

  it("ends when the PIN or the secret changes", () => {
    expect(readSession(cookie, { ...secrets, STAFF_PIN: "654321" }, now)).toBeNull();
    expect(readSession(cookie, { ...secrets, SESSION_SECRET: "b".repeat(32) }, now)).toBeNull();
  });
});
