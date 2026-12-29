import type { BackendDriver, BackendRestAdapter } from "@/core/contracts/api";
import { MockRestAdapter } from "./mock/mockRestAdapter";
import { LegacyRestAdapter } from "./legacy/legacyRestAdapter";
import { RustRestAdapter } from "./rust/rustRestAdapter";

export function getActiveBackendDriver(): BackendDriver {
  const raw = (process.env.BACKEND_DRIVER || "mock").toLowerCase().trim();
  if (raw === "legacy" || raw === "rust") {
    return raw;
  }
  return "mock";
}

let mockSingleton: MockRestAdapter | null = null;
let legacySingleton: LegacyRestAdapter | null = null;
let rustSingleton: RustRestAdapter | null = null;

export function getRestAdapter(driverOverride?: BackendDriver): BackendRestAdapter {
  const driver = driverOverride ?? getActiveBackendDriver();
  switch (driver) {
    case "legacy":
      if (!legacySingleton) legacySingleton = new LegacyRestAdapter();
      return legacySingleton;
    case "rust":
      if (!rustSingleton) rustSingleton = new RustRestAdapter();
      return rustSingleton;
    default:
      if (!mockSingleton) mockSingleton = new MockRestAdapter();
      return mockSingleton;
  }
}
