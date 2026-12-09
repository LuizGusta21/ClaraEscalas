import { defineConfig } from "@playwright/test";

const preview = Boolean(process.env.CLARA_E2E_PREVIEW);
// CLARA_E2E_PORT avoids reusing another server already on the default port.
const port = Number(process.env.CLARA_E2E_PORT) || (preview ? 4173 : 5173);

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report", open: "never" }],
  ],
  outputDir: "test-results",
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    channel: "chrome",
    headless: true,
    viewport: { width: 1440, height: 900 },
    locale: "pt-BR",
    timezoneId: "America/Bahia",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    acceptDownloads: true,
    // The welcome menu after a signup is covered by its own test; elsewhere
    // it would sit in front of the screen under test.
    storageState: {
      cookies: [],
      origins: [
        {
          origin: `http://127.0.0.1:${port}`,
          localStorage: [{ name: "clara.welcome.seen", value: "1" }],
        },
      ],
    },
  },
  webServer: {
    command: preview
      ? `npm run preview -- --port ${port} --strictPort`
      : `npm run dev -- --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
