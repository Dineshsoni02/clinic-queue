import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { addPatient, openNewPatient, test } from "./screens.ts";
import { SERVERS_FILE } from "./settings.ts";

/** Three patients wait for Dr. Rao, and the phone belongs to the last one. */
async function threeWaiting(screens: {
  staff: (path: string) => Promise<Page>;
  phone: (link: string) => Promise<Page>;
}) {
  const reception = await screens.staff("/reception");
  for (const name of ["Asha", "Ravi"]) await addPatient(reception, name, "Dr. Meera Rao");
  const phone = await screens.phone(await addPatient(reception, "Meena", "Dr. Meera Rao"));
  await expect(phone.getByRole("heading", { name: "2 people are ahead of you" })).toBeVisible();
  const doctor = await screens.staff("/doctor/rao");
  return { reception, phone, doctor };
}

test("a phone that was asleep shows nothing old when it wakes up", async ({ screens }) => {
  const { phone, doctor } = await threeWaiting(screens);
  const devTools = await phone.context().newCDPSession(phone);
  const setVisible = (visibilityState: string) =>
    phone.evaluate((visibilityState) => {
      Object.defineProperty(document, "visibilityState", {
        value: visibilityState,
        configurable: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }, visibilityState);

  await setVisible("hidden");
  await phone.evaluate(() => {
    const seen: string[] = [];
    new MutationObserver(() => seen.push(document.body.innerText)).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    });
    Object.assign(window, { seen });
  });
  await devTools.send("Page.setWebLifecycleState", { state: "frozen" });
  await doctor.getByRole("button", { name: "Call 1 Asha" }).click();
  await doctor.getByRole("button", { name: "Next patient: 2 Ravi" }).click();
  await expect(doctor.getByRole("button", { name: "Next patient: 3 Meena" })).toBeEnabled();
  await devTools.send("Page.setWebLifecycleState", { state: "active" });
  await setVisible("visible");

  await expect(phone.getByRole("heading", { name: "You are next" })).toBeVisible();
  const seen = await phone.evaluate(() => (window as unknown as { seen: string[] }).seen);
  expect(seen.length).toBeGreaterThan(0);
  for (const text of seen) expect(text).not.toMatch(/ahead of you/);
});

test("a phone without network says so, and catches up when it is back", async ({ screens }) => {
  const { phone, doctor } = await threeWaiting(screens);
  await phone.context().setOffline(true);
  await expect(phone.getByRole("heading", { name: "No connection" })).toBeVisible();
  await expect(phone.getByText(/^At \d\d:\d\d, 2 people were ahead of you/)).toBeVisible();
  await expect(phone.getByRole("heading", { name: "ahead of you" })).toHaveCount(0);

  await doctor.getByRole("button", { name: "Call 1 Asha" }).click();
  await phone.context().setOffline(false);
  await expect(phone.getByRole("heading", { name: "1 person is ahead of you" })).toBeVisible();
});

test("a lost answer does not put a patient into the queue twice", async ({ screens }) => {
  const reception = await screens.staff("/reception");
  // The server does its work, but its answers do not arrive.
  await reception.route("/api/actions", async (route) => {
    await route.fetch();
    await route.abort();
  });
  await openNewPatient(reception, "Asha", "Dr. Meera Rao");
  await expect(reception.getByText("The server does not answer.")).toBeVisible({ timeout: 15_000 });
  await reception.unroute("/api/actions");

  await reception.getByRole("button", { name: "Give a number" }).click();
  await expect(reception.getByRole("dialog")).toContainText("Asha");
  await reception.getByRole("button", { name: "Done" }).click();
  await expect(reception.getByRole("button", { name: /^\d+ Asha/ })).toHaveCount(1);
});

test("all screens recover when one server process stops and the other crashes", async ({
  screens,
}) => {
  const { reception, phone, doctor } = await threeWaiting(screens);
  const running = () => JSON.parse(readFileSync(SERVERS_FILE, "utf8")) as number[];
  const [first, second] = running();
  for (const [id, signal] of [
    // It has to end although the screens are connected. On Windows, this also just ends it.
    [first, "SIGTERM"],
    [second, "SIGKILL"],
  ] as const) {
    process.kill(id ?? 0, signal);
    await expect.poll(running).not.toContain(id);
    await expect.poll(() => running().length).toBe(2);
  }

  await doctor.getByRole("button", { name: "Call 1 Asha" }).click();
  await expect(phone.getByRole("heading", { name: "1 person is ahead of you" })).toBeVisible();
  await expect(reception.getByRole("button", { name: "1 Asha less than a" })).toBeVisible();
});
