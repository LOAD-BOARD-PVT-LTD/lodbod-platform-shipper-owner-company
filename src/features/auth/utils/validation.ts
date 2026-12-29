export function validateUsernameValue(value?: string): string | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return "Please enter your email or mobile number.";
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
  const isPhone = /^(?:\+?977)?9[678]\d{8}$/.test(trimmed.replace(/[\s-]/g, ""));
  if (!isEmail && !isPhone) {
    return "Enter a valid email address or 10-digit Nepal mobile number.";
  }
  return null;
}

export function validateMobileValue(value?: string): string | null {
  const trimmed = (value ?? "").trim().replace(/[\s-]/g, "");
  if (!trimmed) return "Please enter your mobile number.";
  if (!/^(?:\+?977)?9[78]\d{8}$/.test(trimmed)) {
    return "Enter a valid 10-digit Nepal mobile number (starting with 97 or 98).";
  }
  return null;
}

export function validateAlternativeContactValue(value?: string): string | null {
  const trimmed = (value ?? "").trim().replace(/[\s-]/g, "");
  if (!trimmed) return null;
  const isMobile = /^(?:\+?977)?9[78]\d{8}$/.test(trimmed);
  const isLandline = /^0\d{8}$/.test(trimmed);
  if (!isMobile && !isLandline) {
    return "Enter a valid 10-digit mobile number or 9-digit landline.";
  }
  return null;
}

export function validateEmailValue(value?: string, required = true): string | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed) {
    return required ? "Please input your email address." : null;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return "Enter a valid email address.";
  }
  return null;
}

export function validateFirstNameValue(value?: string): string | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return "First name is required.";
  if (trimmed.length < 2 || trimmed.length > 20) {
    return "First name must be between 2 and 20 characters.";
  }
  if (!/^[A-Za-z\u0900-\u097F]+$/.test(trimmed)) {
    return "First name can only contain letters with no spaces.";
  }
  return null;
}

export function validateMiddleNameValue(value?: string): string | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return null;
  if (trimmed.length > 20) {
    return "Middle name must not exceed 20 characters.";
  }
  if (!/^[A-Za-z\u0900-\u097F-]+(?: [A-Za-z\u0900-\u097F-]+)*$/.test(trimmed)) {
    return "Middle name can only contain letters and single spaces.";
  }
  return null;
}

export function validateLastNameValue(value?: string): string | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return "Last name is required.";
  if (trimmed.length < 2 || trimmed.length > 20) {
    return "Last name must be between 2 and 20 characters.";
  }
  if (!/^[A-Za-z\u0900-\u097F]+$/.test(trimmed)) {
    return "Last name can only contain letters with no spaces.";
  }
  return null;
}

export function validatePanNumberValue(value?: string): string | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return null;
  if (!/^\d{9}$/.test(trimmed)) {
    return "PAN / VAT number must be exactly 9 digits.";
  }
  return null;
}

export function validateCitizenshipNumberValue(value?: string): string | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return null;
  if (!/^[0-9]+([-/][0-9]+)*$/.test(trimmed)) {
    return "Enter a valid citizenship number (e.g. 27-01-75-01923).";
  }
  return null;
}

export function validatePasswordStrength(value?: string): string | null {
  const v = value ?? "";
  if (v.length < 8) return "Password must be at least 8 characters long.";
  if (!/[A-Z]/.test(v)) return "Password must contain at least one uppercase letter.";
  if (!/[a-z]/.test(v)) return "Password must contain at least one lowercase letter.";
  if (!/[0-9]/.test(v)) return "Password must contain at least one number.";
  if (!/[^A-Za-z0-9]/.test(v)) {
    return "Password must contain at least one special character.";
  }
  return null;
}

export function formatBlockedUntil(isoDate: string | null): string {
  if (!isoDate) return "a later time";
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "a later time";
  const day = date.getDate();
  const month = date.toLocaleString("en-US", { month: "long" });
  const year = date.getFullYear();
  let hour = date.getHours();
  const minute = date.getMinutes().toString().padStart(2, "0");
  const second = date.getSeconds().toString().padStart(2, "0");
  const ampm = hour >= 12 ? "PM" : "AM";
  hour = hour % 12 || 12;
  return `${day} ${month} ${year} at ${hour}:${minute}:${second} ${ampm}`;
}
