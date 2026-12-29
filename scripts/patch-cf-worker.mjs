import fs from "node:fs";
import path from "node:path";

const workerPath = path.join(process.cwd(), ".open-next", "worker.js");
if (!fs.existsSync(workerPath)) {
  console.log("[patch-cf-worker] .open-next/worker.js not found, skipping.");
  process.exit(0);
}

const source = fs.readFileSync(workerPath, "utf8");
const dynamicImportRe =
  /^\s*\/\/\s*@ts-expect-error:.*\r?\n\s*const\s+\{\s*handler\s*\}\s*=\s*await\s+import\("\.\/server-functions\/default\/handler\.mjs"\);\r?\n/m;
const simpleDynamicImportRe =
  /\s*const\s+\{\s*handler\s*\}\s*=\s*await\s+import\("\.\/server-functions\/default\/handler\.mjs"\);/m;
const staticImportLine =
  'import { handler } from "./server-functions/default/handler.mjs";\n';

if (source.includes(staticImportLine.trim())) {
  console.log("[patch-cf-worker] handler.mjs already statically imported.");
  process.exit(0);
}

let updated = source;
if (dynamicImportRe.test(updated)) {
  updated = updated.replace(dynamicImportRe, "");
} else if (simpleDynamicImportRe.test(updated)) {
  updated = updated.replace(simpleDynamicImportRe, "");
} else {
  console.log(
    "[patch-cf-worker] Dynamic handler import pattern not found; leaving worker.js unchanged."
  );
  process.exit(0);
}

updated = `${staticImportLine}${updated}`;
fs.writeFileSync(workerPath, updated, "utf8");
console.log(
  "[patch-cf-worker] Hoisted handler.mjs import to top-level in .open-next/worker.js."
);
