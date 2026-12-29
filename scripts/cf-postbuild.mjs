import { spawnSync } from "node:child_process";

const isWorkersCi =
  process.env.WORKERS_CI === "1" || process.env.WORKERS_CI === "true";
const alreadyInOpenNext =
  process.env.NEXT_PRIVATE_STANDALONE === "true" ||
  process.env.SKIP_CF_POSTBUILD === "1";

if (isWorkersCi && !alreadyInOpenNext) {
  const isWin = process.platform === "win32";
  const cmd = isWin ? process.env.ComSpec || "cmd.exe" : "npx";
  const args = isWin
    ? [
        "/d",
        "/s",
        "/c",
        "npx.cmd",
        "opennextjs-cloudflare",
        "build",
        "--skipNextBuild",
      ]
    : ["opennextjs-cloudflare", "build", "--skipNextBuild"];

  const result = spawnSync(cmd, args, {
    stdio: "inherit",
    env: { ...process.env, SKIP_CF_POSTBUILD: "1" },
  });
  if ((result.status ?? 1) !== 0) {
    process.exit(result.status ?? 1);
  }
  const patchResult = spawnSync(
    process.execPath,
    ["scripts/patch-cf-worker.mjs"],
    { stdio: "inherit" }
  );
  process.exit(patchResult.status ?? 1);
}
