export type SupportedLocale = "en" | "ne";

export function formatNumber(
  value: number | string | null | undefined,
  locale: SupportedLocale = "en"
): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return "0";
  return new Intl.NumberFormat(locale === "ne" ? "ne-NP" : "en-NP").format(num);
}

export function formatNpr(
  amount: number | string | null | undefined,
  options?: { decimals?: number; locale?: SupportedLocale }
): string {
  const num = Number(amount);
  const safe = Number.isFinite(num) ? num : 0;
  const decimals = options?.decimals ?? 0;
  const locale = options?.locale ?? "en";
  const formatted = new Intl.NumberFormat(locale === "ne" ? "ne-NP" : "en-NP", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
  return `NPR ${formatted}`;
}

export function formatPercentage(
  value: number | string | null | undefined,
  decimals = 0
): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return "0%";
  return `${num.toFixed(decimals)}%`;
}
