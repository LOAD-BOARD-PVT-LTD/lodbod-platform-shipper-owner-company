import { defineConfig, devices } from "@playwright/test";

const PORT = 3105;
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: {
    timeout: 15_000,
  },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command:
      process.platform === "win32"
        ? `npm.cmd run start -- -p ${PORT}`
        : `npm run start -- -p ${PORT}`,
    url: `${BASE_URL}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      ...process.env,
      BACKEND_DRIVER: "mock",
      SESSION_COOKIE_SECRET: "lodbod-dev-test-secret-key-at-least-32-chars",
      SESSION_COOKIE_SECURE: "false",
      PORT: String(PORT),
    },
  },
});
