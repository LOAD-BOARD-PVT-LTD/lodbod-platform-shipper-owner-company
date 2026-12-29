import { spawnSync } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const DEFAULT_GATE_STEPS = [
  { name: "typecheck", cmd: "npm.cmd", args: ["run", "typecheck"] },
  { name: "lint", cmd: "npm.cmd", args: ["run", "lint"] },
  { name: "test:unit", cmd: "npm.cmd", args: ["run", "test:unit"] },
  { name: "build", cmd: "npm.cmd", args: ["run", "build"] },
  { name: "cf:build", cmd: "npm.cmd", args: ["run", "cf:build"] },
  { name: "wrangler:dry-run", cmd: "npx.cmd", args: ["wrangler", "deploy", "--dry-run"] },
  {
    name: "test:e2e",
    cmd: "npm.cmd",
    args: ["run", "test:e2e"],
    env: { CI: "true" },
    checkPorts: [3105, 3106],
  },
];

export function buildSpawnInvocation(
  step,
  platform = process.platform,
  env = process.env
) {
  const stepArgs = Array.isArray(step.args) ? [...step.args] : [];
  if (platform === "win32") {
    return {
      command: env?.ComSpec || "cmd.exe",
      args: ["/d", "/s", "/c", step.cmd, ...stepArgs],
      options: { windowsVerbatimArguments: false },
    };
  }
  const normalizedCmd = String(step.cmd || "").replace(/\.cmd$/i, "");
  return {
    command: normalizedCmd,
    args: stepArgs,
    options: {},
  };
}

function isPortListening(port, host = "127.0.0.1") {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    let settled = false;
    const finish = (listening) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(listening);
    };
    socket.setTimeout(500);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

export async function checkPortsFree(ports, host = "127.0.0.1") {
  const portList = Array.isArray(ports) ? ports : [];
  const checks = await Promise.all(
    portList.map(async (port) => ({
      port,
      busy: await isPortListening(port, host),
    }))
  );
  const busyPorts = checks.filter((c) => c.busy).map((c) => c.port);
  return {
    ok: busyPorts.length === 0,
    busyPorts,
  };
}

function defaultRunStep(step, mergedEnv) {
  const invocation = buildSpawnInvocation(step, process.platform, mergedEnv);
  return spawnSync(invocation.command, invocation.args, {
    stdio: "inherit",
    env: mergedEnv,
    ...invocation.options,
  });
}

function formatDuration(ms) {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

export async function runPredeployGate({
  steps = DEFAULT_GATE_STEPS,
  runStep = defaultRunStep,
  checkPorts = checkPortsFree,
  logger = console,
  env = process.env,
} = {}) {
  const logInfo = typeof logger?.log === "function" ? logger.log.bind(logger) : console.log;
  const logError =
    typeof logger?.error === "function" ? logger.error.bind(logger) : logInfo;
  const completed = [];
  const totalStart = performance.now();

  for (const step of steps) {
    if (Array.isArray(step.checkPorts) && step.checkPorts.length > 0) {
      const portCheck = await checkPorts(step.checkPorts);
      if (!portCheck?.ok) {
        const busyList =
          Array.isArray(portCheck?.busyPorts) && portCheck.busyPorts.length > 0
            ? portCheck.busyPorts.join(", ")
            : step.checkPorts.join(", ");
        logError(
          `[GATE FAIL] Step "${step.name}" blocked: port(s) already listening (${busyList}). Stop stale servers before running the gate.`
        );
        return 1;
      }
    }

    logInfo(`[GATE] Running step "${step.name}": ${step.cmd} ${(step.args || []).join(" ")}`);
    const stepStart = performance.now();
    const stepEnv = step.env ? { ...env, ...step.env } : env;

    let result;
    try {
      result = await runStep(step, stepEnv);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logError(`[GATE FAIL] Step "${step.name}" failed with error: ${message}`);
      return 1;
    }

    const durationMs = performance.now() - stepStart;

    if (!result || result.error || result.signal || result.status !== 0) {
      const exitCode =
        typeof result?.status === "number" && result.status > 0 ? result.status : 1;
      const reasonParts = [`exit code ${exitCode}`];
      if (result?.signal) reasonParts.push(`signal ${result.signal}`);
      if (result?.error) {
        const errMsg =
          result.error instanceof Error ? result.error.message : String(result.error);
        reasonParts.push(`error: ${errMsg}`);
      }
      logError(
        `[GATE FAIL] Step "${step.name}" failed with ${reasonParts.join(", ")} after ${formatDuration(durationMs)}.`
      );
      return exitCode;
    }

    completed.push({ name: step.name, durationMs });
    logInfo(`[GATE] Step "${step.name}" passed (${formatDuration(durationMs)}).`);
  }

  const totalDurationMs = performance.now() - totalStart;
  const stepSummary = completed
    .map((entry) => `${entry.name}=${formatDuration(entry.durationMs)}`)
    .join(", ");
  logInfo(
    `[GATE PASS] All ${completed.length} pre-deployment gate steps passed in ${formatDuration(totalDurationMs)} (${stepSummary}).`
  );
  return 0;
}

const isCliEntry =
  Boolean(process.argv[1]) &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isCliEntry) {
  runPredeployGate()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err) => {
      console.error(
        `[GATE FAIL] Unexpected error: ${err instanceof Error ? err.message : String(err)}`
      );
      process.exitCode = 1;
    });
}
