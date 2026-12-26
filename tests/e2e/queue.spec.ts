import { expect } from "@playwright/test";
import { addPatient, openNewPatient, scan, test } from "./screens.ts";

test("reception, doctor, phone and waiting room see the same queue", async ({ screens }) => {
  const reception = await screens.staff("/reception");
  const doctor = await screens.staff("/doctor/rao");
  const room = await screens.room();
  const roomOne = room.getByRole("listitem").filter({ hasText: "Dr. Meera Rao" });

  await addPatient(reception, "Asha Nair", "Dr. Meera Rao");
  await openNewPatient(reception, "Ravi Menon", "Dr. Meera Rao");
  const phone = await screens.phone(await scan(reception));
  await reception.getByRole("button", { name: "Done" }).click();
  await expect(phone.getByRole("heading", { name: "Your number 2" })).toBeVisible();
  await expect(phone.getByRole("heading", { name: "1 person is ahead of you" })).toBeVisible();
  await expect(roomOne).toContainText("Next12");

  await doctor.getByRole("button", { name: "Call 1 Asha Nair" }).click();
  await expect(phone.getByRole("heading", { name: "You are next" })).toBeVisible();
  await expect(phone.getByText("Come to the waiting room now")).toBeVisible();
  await expect(roomOne).toContainText("Dr. Meera Rao1Next2");
  await expect(reception.getByRole("button", { name: "1 Asha Nair less than a" })).toBeVisible();

  await doctor.getByRole("button", { name: "Next patient: 2 Ravi Menon" }).click();
  await expect(phone.getByText("It is your turn. Go to room 1 now.")).toBeVisible();
  await expect(roomOne).toContainText("Dr. Meera Rao2Nobody is waiting");

  await doctor.getByRole("button", { name: "Patient is not there" }).click();
  await expect(phone.getByText("You were called, but you were not there")).toBeVisible();

  await reception.getByRole("button", { name: "2 Ravi Menon" }).click();
  await reception.getByRole("button", { name: "Put back in the queue" }).click();
  await expect(reception.getByRole("dialog")).toContainText("Next, expected now");
  await reception.getByRole("button", { name: "Done" }).click();
  await expect(phone.getByRole("heading", { name: "You are next" })).toBeVisible();

  await doctor.getByRole("button", { name: "20 min" }).click();
  await expect(phone.getByText(/^On a break until about \d\d:\d\d$/)).toBeVisible();
  await expect(roomOne).toContainText("On a break until about");
  await doctor.getByRole("button", { name: "I am back" }).click();
  await doctor.getByRole("button", { name: "Call 2 Ravi Menon" }).click();
  await doctor.getByRole("button", { name: "Finish this visit" }).click();
  await expect(phone.getByRole("heading", { name: "Your visit is finished" })).toBeVisible();

  for (const page of [phone, room]) {
    expect(await page.content()).not.toMatch(/Asha|Nair|Ravi|Menon/);
  }
});

test("an urgent patient goes first, and the others see it", async ({ screens }) => {
  const reception = await screens.staff("/reception");
  const phone = await screens.phone(await addPatient(reception, "Asha Nair", "Dr. Sana Iqbal"));
  await addPatient(reception, "Ravi Menon", "Dr. Sana Iqbal");
  await expect(phone.getByRole("heading", { name: "You are next" })).toBeVisible();

  await reception.getByRole("button", { name: "2 Ravi Menon" }).click();
  await reception.getByRole("button", { name: "Mark as urgent" }).click();
  await expect(phone.getByRole("heading", { name: "1 person is ahead of you" })).toBeVisible();
});

test("two receptionists work at the same time", async ({ screens }) => {
  const [first, second] = await Promise.all([
    screens.staff("/reception"),
    screens.staff("/reception"),
  ]);
  const links = await Promise.all([
    addPatient(first, "Asha Nair", "Dr. Meera Rao"),
    addPatient(second, "Ravi Menon", "Dr. Sana Iqbal"),
  ]);
  expect(new Set(links).size).toBe(2);
  for (const page of [first, second]) {
    await expect(page.getByRole("button", { name: /^[12] (Asha Nair|Ravi Menon)/ })).toHaveCount(2);
    await page.getByRole("button", { name: /Asha Nair/ }).click();
  }

  await Promise.all(
    [first, second].map((page) => page.getByRole("button", { name: "Not there" }).click()),
  );
  for (const page of [first, second]) {
    await expect(page.getByRole("button", { name: "Put back in the queue" })).toBeVisible();
  }
});

test("the second half of a slow double click does not call another patient", async ({
  screens,
}) => {
  const reception = await screens.staff("/reception");
  for (const name of ["Asha", "Ravi"]) await addPatient(reception, name, "Dr. Meera Rao");
  const doctor = await screens.staff("/doctor/rao");
  const button = await doctor.getByRole("button", { name: "Call 1 Asha" }).boundingBox();
  const click = () => doctor.mouse.click((button?.x ?? 0) + 50, (button?.y ?? 0) + 20);

  await click();
  await expect(doctor.getByRole("status")).toContainText("Asha");
  await click();
  // Long enough for a wrong call to show up, and for the button to work again.
  await doctor.waitForTimeout(1500);
  await expect(doctor.getByRole("status")).toContainText("Asha");
  await click();
  await expect(doctor.getByRole("status")).toContainText("Ravi");
});
