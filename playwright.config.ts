import fs from "node:fs";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const RUST_PORT = 3105;
const RUST_BASE_URL = `http://127.0.0.1:${RUST_PORT}`;

const MOCK_PORT = 3106;
const MOCK_BASE_URL = `http://127.0.0.1:${MOCK_PORT}`;

function loadEnvLocal(): Record<string, string> {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return {};
  const parsed: Record<string, string> = {};
  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key) {
      parsed[key] = val;
    }
  }
  return parsed;
}

function prepareStandaloneAssets(): boolean {
  const root = process.cwd();
  const standaloneDir = path.join(root, ".next", "standalone");
  const serverEntry = path.join(standaloneDir, "server.js");
  if (!fs.existsSync(serverEntry)) return false;

  const staticSrc = path.join(root, ".next", "static");
  const staticDest = path.join(standaloneDir, ".next", "static");
  if (fs.existsSync(staticSrc)) {
    fs.mkdirSync(path.dirname(staticDest), { recursive: true });
    fs.cpSync(staticSrc, staticDest, { recursive: true, force: true });
  }

  const publicSrc = path.join(root, "public");
  const publicDest = path.join(standaloneDir, "public");
  if (fs.existsSync(publicSrc)) {
    fs.cpSync(publicSrc, publicDest, { recursive: true, force: true });
  }

  return true;
}

const useStandalone = prepareStandaloneAssets();
const dotEnvLocal = loadEnvLocal();

const startServerCommand = (port: number) => {
  if (useStandalone) {
    return "node .next/standalone/server.js";
  }
  return process.platform === "win32"
    ? `npm.cmd run start -- -p ${port}`
    : `npm run start -- -p ${port}`;
};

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
      testMatch: /(rust-live|rust-live-extended)\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        baseURL: RUST_BASE_URL,
      },
    },
    {
      name: "rbac-and-flows",
      testMatch: /(auth-rbac|gate2-regressions|routes-and-flows|domain-workflows|responsive-a11y)\.spec\.ts/,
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
        ...dotEnvLocal,
        HOSTNAME: "127.0.0.1",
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
        ...dotEnvLocal,
        BACKEND_DRIVER: "mock",
        SESSION_COOKIE_SECRET: "lodbod-dev-test-secret-key-at-least-32-chars",
        SESSION_COOKIE_SECURE: "false",
        HOSTNAME: "127.0.0.1",
        PORT: String(MOCK_PORT),
      },
    },
  ],
});
