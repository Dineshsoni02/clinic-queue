import { test as base, devices, expect, type Browser, type Page } from "@playwright/test";
import pg from "pg";
import decodeQR from "qr/decode.js";
import { DATABASE_URL, PIN } from "./settings.ts";

type Screens = {
  /** Opens a staff screen in a browser of its own and signs in. */
  staff: (path: string) => Promise<Page>;
  phone: (link: string) => Promise<Page>;
  room: () => Promise<Page>;
};

/** A test with an empty clinic day. Each screen is a separate browser that shares no cookies. */
export const test = base.extend<{ screens: Screens }>({
  screens: async ({ browser }, use) => {
    await clearDay();
    const opened: Page[] = [];
    const open = async (options: Parameters<Browser["newContext"]>[0]) => {
      const page = await (await browser.newContext(options)).newPage();
      opened.push(page);
      return page;
    };
    await use({
      staff: async (path) => {
        const page = await open({ viewport: { width: 1280, height: 800 } });
        await page.goto(path);
        await signIn(page, PIN);
        await expect(page).toHaveURL(path);
        return page;
      },
      phone: async (link) => {
        const page = await open(devices["Pixel 7"]);
        await page.goto(link);
        return page;
      },
      room: async () => {
        const page = await open({ viewport: { width: 1920, height: 1080 } });
        await page.goto("/room");
        return page;
      },
    });
    for (const page of opened) await page.context().close();
  },
});

export async function signIn(page: Page, pin: string): Promise<void> {
  await page.getByLabel("PIN").fill(pin);
  await page.getByRole("button", { name: "Sign in" }).click();
}

type NewPatient = [name: string, doctor: string, options?: { urgent: boolean }];

/** Adds a patient at the reception, and leaves the dialog with the QR code open. */
export async function openNewPatient(reception: Page, ...patient: NewPatient): Promise<void> {
  const [name, doctor, { urgent } = { urgent: false }] = patient;
  await reception.getByLabel("Name").fill(name);
  await reception.getByRole("radio", { name: doctor }).check();
  if (urgent) await reception.getByRole("checkbox", { name: "Urgent" }).check();
  await reception.getByRole("button", { name: "Give a number" }).click();
}

/** Adds a patient at the reception. Returns the private link. */
export async function addPatient(reception: Page, ...patient: NewPatient): Promise<string> {
  await openNewPatient(reception, ...patient);
  const link = await reception.getByRole("link", { name: "patient’s page" }).getAttribute("href");
  await reception.getByRole("button", { name: "Done" }).click();
  return link ?? "";
}

/** Requests wait for `opened` until the test calls `open`. */
export function createGate(): { opened: Promise<void>; open: () => void } {
  let open = (): void => undefined;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
}

/** Reads the QR code from a picture of the screen, like the camera of a phone. */
export async function scan(page: Page): Promise<string> {
  const picture = await page.getByRole("img", { name: "QR code" }).screenshot();
  const { width, height, data } = await page.evaluate(
    async (url) => {
      const bitmap = await createImageBitmap(await (await fetch(url)).blob());
      const { width, height } = bitmap;
      const context = new OffscreenCanvas(width, height).getContext("2d");
      context?.drawImage(bitmap, 0, 0);
      return { width, height, data: [...(context?.getImageData(0, 0, width, height).data ?? [])] };
    },
    `data:image/png;base64,${picture.toString("base64")}`,
  );
  return decodeQR({ width, height, data: Uint8Array.from(data) });
}

async function clearDay(): Promise<void> {
  const client = new pg.Client(DATABASE_URL);
  await client.connect();
  await client.query("truncate events, patients, wrong_pins");
  await client.end();
}
