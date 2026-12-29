import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it, vi } from "vitest";

interface GateStep {
  name: string;
  cmd: string;
  args: string[];
  env?: Record<string, string>;
  checkPorts?: number[];
}

interface SpawnInvocation {
  command: string;
  args: string[];
  options: {
    windowsVerbatimArguments?: boolean;
    shell?: boolean;
  };
}

interface PortCheckResult {
  ok: boolean;
  busyPorts: number[];
}

interface StepRunResult {
  status: number | null;
  signal?: NodeJS.Signals | null;
  error?: Error;
}

interface PredeployGateModule {
  DEFAULT_GATE_STEPS: GateStep[];
  buildSpawnInvocation: (
    step: GateStep,
    platform?: NodeJS.Platform,
    env?: Record<string, string | undefined>
  ) => SpawnInvocation;
  checkPortsFree: (ports: number[], host?: string) => Promise<PortCheckResult>;
  runPredeployGate: (opts?: {
    steps?: GateStep[];
    runStep?: (
      step: GateStep,
      env: Record<string, string | undefined>
    ) => StepRunResult | Promise<StepRunResult>;
    checkPorts?: (ports: number[]) => Promise<PortCheckResult>;
    logger?: {
      log: (...args: unknown[]) => void;
      error: (...args: unknown[]) => void;
    };
    env?: Record<string, string | undefined>;
  }) => Promise<number>;
}

let gateMod: PredeployGateModule;

beforeAll(async () => {
  const scriptUrl = pathToFileURL(
    path.resolve(process.cwd(), "scripts", "predeploy-gate.mjs")
  ).href;
  gateMod = (await import(scriptUrl)) as PredeployGateModule;
});

function createSpyLogger() {
  const logs: string[] = [];
  const errors: string[] = [];
  return {
    logs,
    errors,
    logger: {
      log: (...args: unknown[]) => logs.push(args.map(String).join(" ")),
      error: (...args: unknown[]) => errors.push(args.map(String).join(" ")),
    },
  };
}

describe("Domain 11 — Pre-Deployment Stage Gate", () => {
  it("defines gate:predeploy script in package.json", () => {
    const pkgRaw = fs.readFileSync(
      path.join(process.cwd(), "package.json"),
      "utf8"
    );
    const pkg = JSON.parse(pkgRaw) as { scripts?: Record<string, string> };
    expect(pkg.scripts?.["gate:predeploy"]).toBe(
      "node scripts/predeploy-gate.mjs"
    );
  });

  it("exports DEFAULT_GATE_STEPS in the exact 7-step deployment order", () => {
    expect(gateMod.DEFAULT_GATE_STEPS).toEqual([
      { name: "typecheck", cmd: "npm.cmd", args: ["run", "typecheck"] },
      { name: "lint", cmd: "npm.cmd", args: ["run", "lint"] },
      { name: "test:unit", cmd: "npm.cmd", args: ["run", "test:unit"] },
      { name: "build", cmd: "npm.cmd", args: ["run", "build"] },
      { name: "cf:build", cmd: "npm.cmd", args: ["run", "cf:build"] },
      {
        name: "wrangler:dry-run",
        cmd: "npx.cmd",
        args: ["wrangler", "deploy", "--dry-run"],
      },
      {
        name: "test:e2e",
        cmd: "npm.cmd",
        args: ["run", "test:e2e"],
        env: { CI: "true" },
        checkPorts: [3105, 3106],
      },
    ]);
  });

  it("builds Windows ComSpec invocation without shell: true and normalizes .cmd on Linux", () => {
    const step = gateMod.DEFAULT_GATE_STEPS[0];

    const winDefault = gateMod.buildSpawnInvocation(step, "win32", {});
    expect(winDefault).toEqual({
      command: "cmd.exe",
      args: ["/d", "/s", "/c", "npm.cmd", "run", "typecheck"],
      options: { windowsVerbatimArguments: false },
    });
    expect(winDefault.options.shell).toBeUndefined();

    const winCustomComSpec = gateMod.buildSpawnInvocation(step, "win32", {
      ComSpec: "C:\\Windows\\System32\\cmd.exe",
    });
    expect(winCustomComSpec).toEqual({
      command: "C:\\Windows\\System32\\cmd.exe",
      args: ["/d", "/s", "/c", "npm.cmd", "run", "typecheck"],
      options: { windowsVerbatimArguments: false },
    });
    expect(winCustomComSpec.options.shell).toBeUndefined();

    const linuxNpm = gateMod.buildSpawnInvocation(step, "linux", {});
    expect(linuxNpm).toEqual({
      command: "npm",
      args: ["run", "typecheck"],
      options: {},
    });

    const wranglerStep = gateMod.DEFAULT_GATE_STEPS[5];
    const linuxNpx = gateMod.buildSpawnInvocation(wranglerStep, "linux", {});
    expect(linuxNpx).toEqual({
      command: "npx",
      args: ["wrangler", "deploy", "--dry-run"],
      options: {},
    });
  });

  it("returns 0 when all 7 steps pass, checking ports and passing CI=true to test:e2e", async () => {
    const executed: Array<{ name: string; ci?: string }> = [];
    const checkPorts = vi.fn(async (ports: number[]) => ({
      ok: true,
      busyPorts: [] as number[],
      checked: ports,
    }));
    const { logs, errors, logger } = createSpyLogger();

    const code = await gateMod.runPredeployGate({
      steps: gateMod.DEFAULT_GATE_STEPS,
      checkPorts: (ports) => checkPorts(ports),
      logger,
      env: { NODE_ENV: "test" },
      runStep: (step, mergedEnv) => {
        executed.push({ name: step.name, ci: mergedEnv.CI });
        return { status: 0, signal: null };
      },
    });

    expect(code).toBe(0);
    expect(errors).toEqual([]);
    expect(checkPorts).toHaveBeenCalledTimes(1);
    expect(checkPorts).toHaveBeenCalledWith([3105, 3106]);
    expect(executed).toEqual([
      { name: "typecheck", ci: undefined },
      { name: "lint", ci: undefined },
      { name: "test:unit", ci: undefined },
      { name: "build", ci: undefined },
      { name: "cf:build", ci: undefined },
      { name: "wrangler:dry-run", ci: undefined },
      { name: "test:e2e", ci: "true" },
    ]);
    const passLog = logs.find((line) => line.includes("[GATE PASS]"));
    expect(passLog).toBeDefined();
    for (const step of gateMod.DEFAULT_GATE_STEPS) {
      expect(passLog).toContain(`${step.name}=`);
    }
  });

  describe("negative-path fail-fast across all 7 steps", () => {
    const failureModes: Array<{ label: string; result: StepRunResult }> = [
      { label: "non-zero exit status 1", result: { status: 1, signal: null } },
      {
        label: "spawn error object",
        result: { status: null, error: new Error("ENOENT") },
      },
      {
        label: "termination signal SIGTERM",
        result: { status: null, signal: "SIGTERM" },
      },
    ];

    for (let failIndex = 0; failIndex < 7; failIndex++) {
      for (const mode of failureModes) {
        it(`aborts at step index ${failIndex} on ${mode.label} without invoking later steps`, async () => {
          const steps = gateMod.DEFAULT_GATE_STEPS;
          const invoked: string[] = [];
          const { errors, logger } = createSpyLogger();

          const code = await gateMod.runPredeployGate({
            steps,
            checkPorts: async () => ({ ok: true, busyPorts: [] }),
            logger,
            env: {},
            runStep: (step) => {
              invoked.push(step.name);
              if (step.name === steps[failIndex].name) {
                return mode.result;
              }
              return { status: 0, signal: null };
            },
          });

          expect(code).not.toBe(0);
          expect(code).toBe(1);
          expect(invoked).toEqual(
            steps.slice(0, failIndex + 1).map((s) => s.name)
          );
          expect(
            errors.some(
              (line) =>
                line.includes("[GATE FAIL]") &&
                line.includes(`"${steps[failIndex].name}"`)
            )
          ).toBe(true);
        });
      }
    }
  });

  it("detects live busy TCP server ports and passes on unused ephemeral ports with real checkPortsFree", async () => {
    const busyServer = net.createServer();
    await new Promise<void>((resolve) => {
      busyServer.listen(0, "127.0.0.1", () => resolve());
    });
    const busyAddr = busyServer.address();
    if (!busyAddr || typeof busyAddr === "string") {
      busyServer.close();
      throw new Error("Expected numeric TCP address for busyServer");
    }
    const busyPort = busyAddr.port;

    const freeServer = net.createServer();
    await new Promise<void>((resolve) => {
      freeServer.listen(0, "127.0.0.1", () => resolve());
    });
    const freeAddr = freeServer.address();
    if (!freeAddr || typeof freeAddr === "string") {
      busyServer.close();
      freeServer.close();
      throw new Error("Expected numeric TCP address for freeServer");
    }
    const unusedPort = freeAddr.port;
    await new Promise<void>((resolve) => freeServer.close(() => resolve()));

    try {
      const busyCheck = await gateMod.checkPortsFree(
        [busyPort, unusedPort],
        "127.0.0.1"
      );
      expect(busyCheck).toEqual({ ok: false, busyPorts: [busyPort] });

      const freeCheck = await gateMod.checkPortsFree([unusedPort], "127.0.0.1");
      expect(freeCheck).toEqual({ ok: true, busyPorts: [] });
    } finally {
      await new Promise<void>((resolve) => busyServer.close(() => resolve()));
    }
  });

  it("fails fast before test:e2e when checkPorts reports busy ports", async () => {
    const invoked: string[] = [];
    const { errors, logger } = createSpyLogger();

    const code = await gateMod.runPredeployGate({
      steps: gateMod.DEFAULT_GATE_STEPS,
      checkPorts: async () => ({ ok: false, busyPorts: [3105] }),
      logger,
      env: {},
      runStep: (step) => {
        invoked.push(step.name);
        return { status: 0, signal: null };
      },
    });

    expect(code).toBe(1);
    expect(invoked).toEqual([
      "typecheck",
      "lint",
      "test:unit",
      "build",
      "cf:build",
      "wrangler:dry-run",
    ]);
    expect(invoked).not.toContain("test:e2e");
    expect(
      errors.some(
        (line) =>
          line.includes("[GATE FAIL]") &&
          line.includes('"test:e2e"') &&
          line.includes("3105")
      )
    ).toBe(true);
  });
});
