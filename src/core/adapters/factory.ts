import type { BackendDriver, BackendRestAdapter } from "@/core/contracts/api";
import { LegacyRestAdapter } from "./legacy/legacyRestAdapter";
import { RustRestAdapter } from "./rust/rustRestAdapter";

export function getActiveBackendDriver(): BackendDriver {
  const raw = (process.env.BACKEND_DRIVER || "").toLowerCase().trim();
  if (raw === "legacy") {
    return "legacy";
  }
  if (raw === "rust") {
    return "rust";
  }
  if (raw === "mock" && process.env.NODE_ENV !== "production") {
    return "mock";
  }
  return "rust";
}

let mockSingleton: BackendRestAdapter | null = null;
let legacySingleton: LegacyRestAdapter | null = null;
let rustSingleton: RustRestAdapter | null = null;

export function registerTestMockAdapter(adapter: BackendRestAdapter | null): void {
  mockSingleton = adapter;
}

export function getRestAdapter(driverOverride?: BackendDriver): BackendRestAdapter {
  const driver = driverOverride ?? getActiveBackendDriver();
  switch (driver) {
    case "legacy":
      if (!legacySingleton) legacySingleton = new LegacyRestAdapter();
      return legacySingleton;
    case "mock": {
      if (process.env.NODE_ENV === "production") {
        throw new Error(
          "Mock backend driver is disabled in production. Set BACKEND_DRIVER=rust or legacy."
        );
      }
      if (!mockSingleton) {
        throw new Error(
          "MockRestAdapter is not registered. Register it via registerTestMockAdapter in test setup."
        );
      }
      return mockSingleton;
    }
    default:
      if (!rustSingleton) rustSingleton = new RustRestAdapter();
      return rustSingleton;
  }
}
