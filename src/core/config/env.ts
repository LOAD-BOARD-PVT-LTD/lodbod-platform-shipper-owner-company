export type RuntimeBackendDriver = "mock" | "legacy" | "rust";

export interface RuntimeEnvValidationResult {
  valid: boolean;
  driver: RuntimeBackendDriver;
  warnings: string[];
}

function isValidHttpUrl(raw: string | undefined): boolean {
  if (!raw || !raw.trim()) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function validateRuntimeEnv(
  env: Record<string, string | undefined> = process.env
): RuntimeEnvValidationResult {
  const warnings: string[] = [];
  const rawDriver = (env.BACKEND_DRIVER || "").toLowerCase().trim();
  const validDrivers = new Set<RuntimeBackendDriver>(["mock", "legacy", "rust"]);

  let driver: RuntimeBackendDriver = "rust";
  if (!rawDriver) {
    driver = "rust";
  } else if (validDrivers.has(rawDriver as RuntimeBackendDriver)) {
    driver = rawDriver as RuntimeBackendDriver;
  } else {
    warnings.push(`Unknown BACKEND_DRIVER "${rawDriver}"; defaulting to "rust".`);
  }

  if (env.NODE_ENV === "production" && driver === "mock") {
    warnings.push("BACKEND_DRIVER=mock is not allowed in production.");
  }

  if (driver === "rust" && !isValidHttpUrl(env.RUST_API_BASE_URL)) {
    warnings.push("RUST_API_BASE_URL must be a valid http(s) URL when BACKEND_DRIVER=rust.");
  }

  if (driver === "legacy" && !isValidHttpUrl(env.LEGACY_API_BASE_URL)) {
    warnings.push("LEGACY_API_BASE_URL must be a valid http(s) URL when BACKEND_DRIVER=legacy.");
  }

  if (env.NODE_ENV === "production") {
    const secret = env.SESSION_COOKIE_SECRET?.trim() ?? "";
    if (secret.length < 32) {
      warnings.push(
        "SESSION_COOKIE_SECRET must be set to at least 32 characters in production."
      );
    }
  }

  if (env.MAX_UPLOAD_FILES !== undefined && env.MAX_UPLOAD_FILES.trim() !== "") {
    const maxFiles = Number(env.MAX_UPLOAD_FILES);
    if (!Number.isInteger(maxFiles) || maxFiles <= 0) {
      warnings.push("MAX_UPLOAD_FILES must be a positive integer.");
    }
  }

  return {
    valid: warnings.length === 0,
    driver,
    warnings,
  };
}
