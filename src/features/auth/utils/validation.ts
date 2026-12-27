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
  if (!/^(?:\+?977)?9[678]\d{8}$/.test(trimmed)) {
    return "Enter a valid 10-digit Nepal mobile number (starting with 96/97/98).";
  }
  return null;
}

export function validatePasswordStrength(value?: string): string | null {
  const v = value ?? "";
  if (v.length < 8) return "Password must be at least 8 characters long.";
  if (!/[A-Z]/.test(v)) return "Password must contain at least one uppercase letter.";
  if (!/[a-z]/.test(v)) return "Password must contain at least one lowercase letter.";
  if (!/[0-9]/.test(v)) return "Password must contain at least one number.";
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
