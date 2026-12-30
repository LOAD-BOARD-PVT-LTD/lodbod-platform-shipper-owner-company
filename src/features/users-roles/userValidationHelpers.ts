export interface UniqueCheckResponse {
  success: boolean;
  data?: unknown;
  error?: { message?: string } | null;
}

export interface UniqueCheckResult {
  duplicate: boolean;
  message?: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function isUniqueCheckDuplicate(
  res: UniqueCheckResponse,
  defaultDuplicateMessage = "This value is already registered."
): UniqueCheckResult {
  if (!res.success) {
    return {
      duplicate: true,
      message: res.error?.message || defaultDuplicateMessage,
    };
  }

  const outer = asRecord(res.data);
  const inner = outer ? asRecord(outer.data) : null;
  const target = inner ?? outer;

  if (target) {
    const isTaken =
      target.exists === true ||
      target.isUnique === false ||
      target.unique === false ||
      target.available === false;

    if (isTaken) {
      const serverMsg =
        typeof target.message === "string" && target.message.trim()
          ? target.message.trim()
          : undefined;
      return {
        duplicate: true,
        message: serverMsg || defaultDuplicateMessage,
      };
    }
  }

  return { duplicate: false };
}

export type UserFormUniqueField =
  | "contactNumber"
  | "email"
  | "panNumber"
  | "citizenshipNumber"
  | "licenseNumber";

export interface FormattedUserSaveError {
  field?: UserFormUniqueField;
  message: string;
}

export function formatUserSaveError(
  rawMessage?: string | null,
  fallbackMessage = "Failed to save record."
): FormattedUserSaveError {
  const raw = (rawMessage ?? "").trim();
  if (!raw) {
    return { message: fallbackMessage };
  }

  const lower = raw.toLowerCase();

  if (
    lower.includes("uq_usr_user_contact_active") ||
    (lower.includes("duplicate") && lower.includes("contact"))
  ) {
    return {
      field: "contactNumber",
      message:
        "This contact number is already registered to an active account. Please use a different 10-digit mobile number.",
    };
  }

  if (
    lower.includes("uq_usr_user_email_active") ||
    (lower.includes("duplicate") && lower.includes("email"))
  ) {
    return {
      field: "email",
      message:
        "This email address is already registered to an active account. Please use a different email address.",
    };
  }

  if (lower.includes("pan") && (lower.includes("duplicate") || lower.includes("unique"))) {
    return {
      field: "panNumber",
      message:
        "This PAN/VAT number is already registered. Please verify and try again.",
    };
  }

  if (
    lower.includes("citizenship") &&
    (lower.includes("duplicate") || lower.includes("unique"))
  ) {
    return {
      field: "citizenshipNumber",
      message:
        "This citizenship number is already registered. Please verify and try again.",
    };
  }

  if (
    lower.includes("license") &&
    (lower.includes("duplicate") || lower.includes("unique"))
  ) {
    return {
      field: "licenseNumber",
      message:
        "This license number is already registered. Please verify and try again.",
    };
  }

  if (lower.includes("duplicate key value violates unique constraint")) {
    return {
      message:
        "A record with these unique details already exists. Please check the contact number, email, and ID numbers.",
    };
  }

  return { message: raw };
}
