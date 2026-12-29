export interface ClientErrorContext {
  boundary?: string;
  digest?: string;
  path?: string;
  source?: string;
}

export interface ErrorTelemetryPayload {
  level: "error";
  type: "client_error";
  name: string;
  message: string;
  timestamp: string;
  boundary?: string;
  digest?: string;
  path?: string;
  source?: string;
}

type ErrorSink = (payload: ErrorTelemetryPayload) => void;

let customErrorSink: ErrorSink | null = null;

export function registerErrorSink(sink: ErrorSink | null): void {
  customErrorSink = sink;
}

export function getSafeErrorMessage(error: unknown, fallback: string): string {
  if (process.env.NODE_ENV === "production") {
    return fallback;
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  if (typeof error === "string" && error.trim()) {
    return error;
  }
  return fallback;
}

function redactSensitive(text: string): string {
  return text
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/lodbod_session(?:_tok)?=[^;\s]+/gi, "lodbod_session=[REDACTED]")
    .slice(0, 500);
}

export function reportClientError(
  error: unknown,
  context: ClientErrorContext = {}
): ErrorTelemetryPayload {
  const errObj = error instanceof Error ? error : null;
  const payload: ErrorTelemetryPayload = {
    level: "error",
    type: "client_error",
    name: errObj?.name || "Error",
    message: redactSensitive(
      errObj?.message || (typeof error === "string" ? error : "Unknown client error")
    ),
    timestamp: new Date().toISOString(),
    ...(context.boundary ? { boundary: context.boundary } : {}),
    ...(context.digest ? { digest: context.digest } : {}),
    ...(context.path
      ? { path: context.path }
      : typeof window !== "undefined"
      ? { path: window.location.pathname }
      : {}),
    ...(context.source ? { source: context.source } : {}),
  };

  if (customErrorSink) {
    customErrorSink(payload);
  } else if (process.env.NODE_ENV !== "test") {
    console.error(JSON.stringify(payload));
  }

  return payload;
}

export function installGlobalErrorListeners(): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  const onError = (event: ErrorEvent) => {
    reportClientError(event.error ?? event.message, {
      boundary: "window.error",
      source: event.filename || undefined,
    });
  };

  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    reportClientError(event.reason, {
      boundary: "window.unhandledrejection",
    });
  };

  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onUnhandledRejection);

  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onUnhandledRejection);
  };
}
