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

const mockSingleton = new MockRestAdapter();
const legacySingleton = new LegacyRestAdapter();
const rustSingleton = new RustRestAdapter();

export function getRestAdapter(driverOverride?: BackendDriver): BackendRestAdapter {
  const driver = driverOverride ?? getActiveBackendDriver();
  switch (driver) {
    case "legacy":
      return legacySingleton;
    case "rust":
      return rustSingleton;
    default:
      return mockSingleton;
  }
}
