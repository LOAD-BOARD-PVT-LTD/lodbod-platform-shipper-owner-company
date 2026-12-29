import type { PromotionCodeDto } from "@/core/contracts/domain";

export type BackendPromotionType = "percentage" | "fixed_amount";
export type UsageLimitType = "single" | "multiple" | "unlimited";

export interface NormalizedPromotion extends PromotionCodeDto {
  usageLimitType: UsageLimitType;
  perUserLimit?: number;
  appliedTo: string[];
  notifyThrow: string[];
  isActive: boolean;
  appliedBy?: string;
  appliedUserContact?: string;
  discountAmount?: number;
  usedAt?: string;
}

export interface PromotionFormInput {
  code?: string;
  promotionName?: string;
  promotionType?: BackendPromotionType;
  discountValue?: number | string;
  maxDiscountAmount?: number | string | null;
  minTransactionAmount?: number | string | null;
  appliedTo?: string[];
  usageLimitType?: UsageLimitType;
  perUserLimit?: number | string | null;
  startDate?: string | null;
  endDate?: string | null;
  notifyThrow?: string[];
  isActive?: boolean;
}

export interface PromotionApiPayload {
  code: string;
  promotionName: string;
  promotionType: BackendPromotionType;
  discountValue: number;
  maxDiscountAmount?: number;
  minTransactionAmount?: number;
  appliedTo: string[];
  usageLimitType: UsageLimitType;
  perUserLimit?: number;
  startDate: string;
  endDate: string;
  notifyThrow: string[];
  isActive: boolean;
}

function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
      .map((v) => v.trim());
  }
  if (typeof value === "string" && value.trim().length > 0) {
    return value
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
  }
  return [];
}

function toOptionalNumber(value: unknown): number | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function toDateOnlyString(value: unknown, fallback: string): string {
  if (typeof value === "string" && value.trim()) {
    return value.trim().slice(0, 10);
  }
  return fallback;
}

export function normalizePromotion(raw: unknown): NormalizedPromotion {
  const outer = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const nestedPromo =
    outer.promotion && typeof outer.promotion === "object"
      ? (outer.promotion as Record<string, unknown>)
      : null;
  const obj: Record<string, unknown> = nestedPromo ? { ...nestedPromo, ...outer } : outer;

  const userObj =
    outer.user && typeof outer.user === "object"
      ? (outer.user as Record<string, unknown>)
      : null;
  const userCompany =
    userObj?.company && typeof userObj.company === "object"
      ? (userObj.company as Record<string, unknown>)
      : null;
  const appliedBy = userObj
    ? String(
        userCompany?.companyName ??
          ([userObj.firstName, userObj.middleName, userObj.lastName]
            .filter(Boolean)
            .join(" ") ||
            userObj.email ||
            "")
      )
    : undefined;
  const appliedUserContact = userObj?.contactNumber
    ? String(userObj.contactNumber)
    : undefined;
  const discountAmount = toOptionalNumber(
    outer.discountAmount ?? outer.discount_amount ?? nestedPromo?.discountAmount
  );
  const usedAt = outer.usedAt ?? outer.used_at ?? outer.appliedAt ?? outer.applied_at;

  const idNum = Number(
    obj.promotionId ?? obj.promotion_id ?? nestedPromo?.promotionId ?? obj.id ?? 0
  );
  const promotionId = Number.isFinite(idNum) ? idNum : 0;

  const code = String(nestedPromo?.code ?? obj.code ?? "").trim();
  const title = String(
    nestedPromo?.promotionName ??
      nestedPromo?.promotion_name ??
      obj.promotionName ??
      obj.promotion_name ??
      obj.title ??
      code
  ).trim();

  const rawType = String(
    nestedPromo?.promotionType ??
      nestedPromo?.promotion_type ??
      obj.promotionType ??
      obj.promotion_type ??
      obj.discountType ??
      obj.discount_type ??
      "percentage"
  )
    .trim()
    .toLowerCase();
  const discountType: "PERCENTAGE" | "FLAT" =
    rawType === "percentage" || rawType === "percent" ? "PERCENTAGE" : "FLAT";

  const discountVal = Number(
    nestedPromo?.discountValue ?? obj.discountValue ?? obj.discount_value ?? discountAmount ?? 0
  );
  const discountValue = Number.isFinite(discountVal) ? discountVal : 0;

  const maxDiscount = toOptionalNumber(
    obj.maxDiscountAmount ??
      obj.max_discount_amount ??
      obj.maxDiscount ??
      obj.max_discount ??
      nestedPromo?.maxDiscountAmount
  );
  const minOrderAmount = toOptionalNumber(
    obj.minTransactionAmount ??
      obj.min_transaction_amount ??
      obj.minOrderAmount ??
      obj.min_order_amount ??
      nestedPromo?.minTransactionAmount
  );

  const rawLimitType = String(
    nestedPromo?.usageLimitType ?? obj.usageLimitType ?? obj.usage_limit_type ?? "multiple"
  )
    .trim()
    .toLowerCase();
  const usageLimitType: UsageLimitType =
    rawLimitType === "single" || rawLimitType === "unlimited" ? rawLimitType : "multiple";

  const perUserLimit = toOptionalNumber(
    obj.perUserLimit ?? obj.per_user_limit ?? obj.usageLimit ?? obj.usage_limit
  );
  const usedCountNum = Number(obj.usedCount ?? obj.used_count ?? 0);
  const usedCount = Number.isFinite(usedCountNum) ? usedCountNum : 0;

  const appliedTo = toStringArray(
    obj.appliedTo ?? obj.applied_to ?? nestedPromo?.appliedTo
  );
  const notifyThrow = toStringArray(
    obj.notifyThrow ??
      obj.notify_throw ??
      obj.notifyChannels ??
      obj.notify_channels ??
      nestedPromo?.notifyThrow
  );

  const validFrom = toDateOnlyString(
    obj.startDate ??
      obj.start_date ??
      obj.validFrom ??
      obj.valid_from ??
      nestedPromo?.startDate,
    ""
  );
  const validTo = toDateOnlyString(
    obj.endDate ??
      obj.end_date ??
      obj.validTo ??
      obj.valid_to ??
      nestedPromo?.endDate,
    ""
  );

  const rawStatus = String(obj.status ?? nestedPromo?.status ?? "").trim().toUpperCase();
  const hasIsActive = "isActive" in obj || "is_active" in obj;
  const isActive = hasIsActive
    ? Boolean(obj.isActive ?? obj.is_active)
    : rawStatus !== "INACTIVE" && rawStatus !== "EXPIRED";

  const isExpired =
    Boolean(validTo) && new Date(`${validTo}T23:59:59`).getTime() < Date.now();
  const status: PromotionCodeDto["status"] =
    rawStatus === "EXPIRED" || isExpired
      ? "EXPIRED"
      : isActive
      ? "ACTIVE"
      : "INACTIVE";

  return {
    promotionId,
    code,
    title,
    discountType,
    discountValue,
    ...(maxDiscount !== undefined ? { maxDiscount } : {}),
    ...(minOrderAmount !== undefined ? { minOrderAmount } : {}),
    validFrom,
    validTo,
    ...(perUserLimit !== undefined ? { usageLimit: perUserLimit } : {}),
    usedCount,
    status,
    usageLimitType,
    ...(perUserLimit !== undefined ? { perUserLimit } : {}),
    appliedTo,
    notifyThrow,
    isActive,
    ...(appliedBy ? { appliedBy } : {}),
    ...(appliedUserContact ? { appliedUserContact } : {}),
    ...(discountAmount !== undefined ? { discountAmount } : {}),
    ...(typeof usedAt === "string" && usedAt ? { usedAt } : {}),
  };
}

function toRfc3339Date(value: unknown, fallbackDate: string, endOfDay: boolean): string {
  const raw = typeof value === "string" && value.trim() ? value.trim() : fallbackDate;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return endOfDay ? `${raw}T23:59:59Z` : `${raw}T00:00:00Z`;
  }
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString();
  }
  return endOfDay ? `${fallbackDate}T23:59:59Z` : `${fallbackDate}T00:00:00Z`;
}

export function buildPromotionPayload(input: PromotionFormInput): PromotionApiPayload {
  const promotionType: BackendPromotionType =
    input.promotionType === "fixed_amount" ? "fixed_amount" : "percentage";
  const usageLimitType: UsageLimitType =
    input.usageLimitType === "single" || input.usageLimitType === "unlimited"
      ? input.usageLimitType
      : "multiple";

  const maxDiscountAmount = toOptionalNumber(input.maxDiscountAmount);
  const minTransactionAmount = toOptionalNumber(input.minTransactionAmount);
  const perUserLimit = toOptionalNumber(input.perUserLimit);

  const payload: PromotionApiPayload = {
    code: String(input.code ?? "").trim().toUpperCase(),
    promotionName: String(input.promotionName ?? "").trim(),
    promotionType,
    discountValue: Number(input.discountValue ?? 0),
    appliedTo: Array.isArray(input.appliedTo) ? input.appliedTo.filter(Boolean) : [],
    usageLimitType,
    startDate: toRfc3339Date(input.startDate, "2026-12-25", false),
    endDate: toRfc3339Date(input.endDate, "2027-03-31", true),
    notifyThrow: Array.isArray(input.notifyThrow) ? input.notifyThrow.filter(Boolean) : [],
    isActive: Boolean(input.isActive),
  };

  if (maxDiscountAmount !== undefined && maxDiscountAmount > 0) {
    payload.maxDiscountAmount = maxDiscountAmount;
  }
  if (minTransactionAmount !== undefined && minTransactionAmount >= 0) {
    payload.minTransactionAmount = minTransactionAmount;
  }
  if (usageLimitType === "multiple" && perUserLimit !== undefined && perUserLimit >= 1) {
    payload.perUserLimit = Math.floor(perUserLimit);
  }

  return payload;
}
