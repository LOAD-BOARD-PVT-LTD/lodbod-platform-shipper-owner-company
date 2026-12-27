import dayjs from "dayjs";
import { convertAdToBs } from "@/features/shared/components/NepaliDateInput";

export type PlateType = "PROVINCIAL" | "ZONAL" | "EMBOSSED";

export const NEPAL_PROVINCES = [
  { key: "Koshi", label: "Koshi (Ko Pra)" },
  { key: "Madhesh", label: "Madhesh (Ma Pra)" },
  { key: "Bagmati", label: "Bagmati (Ba Pra)" },
  { key: "Gandaki", label: "Gandaki (Ga Pra)" },
  { key: "Lumbini", label: "Lumbini (Lu Pra)" },
  { key: "Karnali", label: "Karnali (Ka Pra)" },
  { key: "Sudurpaschim", label: "Sudurpaschim (Su Pra)" },
];

export const NEPAL_ZONES = [
  "ME", "KO", "SA", "JA", "BA", "NA", "GA", "LU", "DH", "RA", "BH", "KA", "SE", "MA",
];

export const PLATE_SYMBOLS = ["KA", "KHA", "GA", "GHA", "CHA", "JA", "PA", "BA"];

export const EMBOSSED_STATES = [
  { key: "State-1", label: "Province 1 / Koshi" },
  { key: "State-2", label: "Province 2 / Madhesh" },
  { key: "State-3", label: "Bagmati (State-3)" },
  { key: "State-4", label: "Gandaki (State-4)" },
  { key: "State-5", label: "Lumbini (State-5)" },
  { key: "State-6", label: "Karnali (State-6)" },
  { key: "State-7", label: "Sudurpaschim (State-7)" },
];

export function formatPlateParts(
  plateType: PlateType,
  parts: {
    province?: string;
    registeredOffice?: string;
    lotNumber?: string;
    symbol?: string;
    number?: string;
    zonalCode?: string;
    state?: string;
    vehicleTypeInPlate?: string;
    embossedVAIC?: string;
  }
): string {
  if (plateType === "PROVINCIAL") {
    return [
      parts.province,
      parts.registeredOffice,
      parts.lotNumber,
      parts.symbol,
      parts.number,
    ]
      .filter(Boolean)
      .join("-");
  }
  if (plateType === "ZONAL") {
    return [parts.zonalCode, parts.lotNumber, parts.symbol, parts.number]
      .filter(Boolean)
      .join("-");
  }
  return [parts.state, parts.vehicleTypeInPlate, parts.embossedVAIC, parts.number]
    .filter(Boolean)
    .join("-");
}

export function normalizeVehicleNumber(num: string): string {
  return num.trim().replace(/\s+/g, "-").toUpperCase();
}

export type ExpiryHealth = "VALID" | "EXPIRING_SOON" | "EXPIRED" | "MISSING";

export function getExpiryHealth(isoDate?: string | null): {
  status: ExpiryHealth;
  daysRemaining: number | null;
  label: string;
} {
  if (!isoDate) {
    return { status: "MISSING", daysRemaining: null, label: "Not Set" };
  }
  const parsed = dayjs(isoDate);
  if (!parsed.isValid()) {
    return { status: "MISSING", daysRemaining: null, label: "Invalid Date" };
  }
  const days = parsed.startOf("day").diff(dayjs().startOf("day"), "day");
  if (days < 0) {
    return { status: "EXPIRED", daysRemaining: days, label: `Expired (${Math.abs(days)}d ago)` };
  }
  if (days <= 30) {
    return { status: "EXPIRING_SOON", daysRemaining: days, label: `Expiring in ${days}d` };
  }
  return { status: "VALID", daysRemaining: days, label: `Valid (${days}d left)` };
}

export function formatDualDate(isoDate?: string | null): string {
  if (!isoDate) return "—";
  const d = dayjs(isoDate);
  if (!d.isValid()) return String(isoDate);
  const bs = convertAdToBs(d.format("YYYY-MM-DD"));
  return bs ? `${d.format("YYYY-MM-DD")} (${bs} BS)` : d.format("YYYY-MM-DD");
}
