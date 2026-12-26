import { defineConfig } from "@playwright/test";
import { DATABASE_URL, PIN, PORT } from "./tests/e2e/settings.ts";

const isCi = process.env.CI !== undefined;

export default defineConfig({
  testDir: "tests/e2e",
  // All tests share one clinic day.
  workers: 1,
  forbidOnly: isCi,
  // Longer than usual, because the machines of the CI are slow. Nothing waits longer than it has to.
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: isCi ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    // The installed Chrome on a developer's computer, the downloaded Chromium in CI.
    ...(isCi ? {} : { channel: "chrome" }),
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node tests/e2e/server.ts",
    url: `http://localhost:${PORT}/room`,
    env: {
      DATABASE_URL,
      STAFF_PIN: PIN,
      SESSION_SECRET: "only-for-the-tests-on-this-computer",
      CLINIC_FILE: "tests/e2e/clinic.json",
    },
  },
});
