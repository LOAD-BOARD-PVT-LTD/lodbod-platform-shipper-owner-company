import type { OrderDto } from "@/core/contracts/domain";

export const SHIPMENT_MATERIALS: string[] = [
  "Furniture & wood product",
  "Car spare parts",
  "Machinery or machinery parts",
  "Food & beverages",
  "Textile, apparel or leather products",
  "Medical devices & supply",
  "Sanitary products",
  "Construction Materials",
  "Biscuits",
  "Snacks",
  "Noodles",
];

export const SHIPMENT_NATURES: string[] = [
  "Stackable",
  "Fragile Items",
  "Hazardous/Dangerous Goods",
  "Heavy Cargo",
  "Covered",
];

export const PAYMENT_PARTNERS = [
  {
    key: "CONNECT_IPS" as const,
    name: "ConnectIPS",
    logo: "/images/ConnectIPS.png",
    description: "Instant inter-bank settlement via Nepal Clearing House (NCHL)",
  },
  {
    key: "NEPAL_PAY" as const,
    name: "NepalPay",
    logo: "/images/NepalPayLogo.png",
    description: "QR & mobile banking checkout via NepalPay",
  },
];

export const MAX_CSV_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_CSV_ROWS = 5_000;

export function formatNpr(amount?: number | null): string {
  if (amount === undefined || amount === null || Number.isNaN(amount)) return "—";
  return `NPR ${Number(amount).toLocaleString("en-NP")}`;
}

export function normalizeOrderList(data: unknown): OrderDto[] {
  if (Array.isArray(data)) return data as OrderDto[];
  return [];
}
