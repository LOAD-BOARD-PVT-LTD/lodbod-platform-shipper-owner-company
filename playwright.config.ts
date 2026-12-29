import { defineConfig, devices } from "@playwright/test";

const RUST_PORT = 3105;
const RUST_BASE_URL = `http://127.0.0.1:${RUST_PORT}`;

const MOCK_PORT = 3106;
const MOCK_BASE_URL = `http://127.0.0.1:${MOCK_PORT}`;

const startServerCommand = (port: number) =>
  process.platform === "win32"
    ? `npm.cmd run start -- -p ${port}`
    : `npm run start -- -p ${port}`;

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
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "rust-live",
      testMatch: /rust-live\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        baseURL: RUST_BASE_URL,
      },
    },
    {
      name: "rbac-and-flows",
      testMatch: /(auth-rbac|gate2-regressions|routes-and-flows)\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        baseURL: MOCK_BASE_URL,
      },
    },
  ],
  webServer: [
    {
      // Honors .env.local (BACKEND_DRIVER=rust, RUST_API_BASE_URL, RUST_WS_BASE_URL)
      command: startServerCommand(RUST_PORT),
      url: `${RUST_BASE_URL}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        ...process.env,
        PORT: String(RUST_PORT),
      },
    },
    {
      command: startServerCommand(MOCK_PORT),
      url: `${MOCK_BASE_URL}/api/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        ...process.env,
        BACKEND_DRIVER: "mock",
        SESSION_COOKIE_SECRET: "lodbod-dev-test-secret-key-at-least-32-chars",
        SESSION_COOKIE_SECURE: "false",
        PORT: String(MOCK_PORT),
      },
    },
  ],
});
