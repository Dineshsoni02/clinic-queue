import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";
import { addPatient, signIn, test } from "./screens.ts";
import { PIN } from "./settings.ts";

test("staff screens need the PIN", async ({ page, screens }) => {
  await page.goto("/doctor/rao");
  await signIn(page, "000000");
  await expect(page.getByText("That is not the PIN. Please try again.")).toBeVisible();
  await signIn(page, PIN);
  await expect(page.getByRole("heading", { name: "Dr. Meera Rao, room 1" })).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/");
  await page.goBack();
  await expect(page.getByLabel("PIN")).toBeVisible();

  const stranger = await screens.room();
  const command = { type: "added", doctor: "rao", name: "Asha", urgent: false };
  const answer = await stranger.request.post("/api/actions", {
    data: { id: randomUUID(), command },
  });
  expect(answer.status()).toBe(401);
  for (const path of ["/api/live/reception", "/api/live/doctor/rao"]) {
    expect(await (await stranger.request.get(path)).text()).toBe("event: gone\ndata: {}\n\n");
  }
});

test("the PIN page never leads to another site", async ({ page }) => {
  await page.goto("/login?next=//example.com");
  await signIn(page, PIN);
  await expect(page).toHaveURL("/reception");
});

test("a wrong link says what to do", async ({ screens }) => {
  const phone = await screens.phone("/p/AAAAAAAAAAAAAAAAAAAAAA");
  await expect(phone.getByRole("heading", { name: "This link does not work" })).toBeVisible();
});

test("the screens have no accessibility problems that a tool can find", async ({ screens }) => {
  const reception = await screens.staff("/reception");
  const doctor = await screens.staff("/doctor/rao");
  const phone = await screens.phone(await addPatient(reception, "Asha Nair", "Dr. Meera Rao"));
  const room = await screens.room();
  await reception.getByRole("button", { name: "1 Asha Nair" }).click();
  for (const page of [reception, doctor, phone, room]) {
    await expect(page.getByRole("heading").first()).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  }

  await doctor.getByRole("button", { name: "Call 1 Asha Nair" }).click();
  await expect(phone.getByText("It is your turn")).toBeVisible();
  for (const page of [doctor, phone, room]) {
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations).toEqual([]);
  }
});
