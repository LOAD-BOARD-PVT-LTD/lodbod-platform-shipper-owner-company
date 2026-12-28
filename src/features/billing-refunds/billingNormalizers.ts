import type { SubscriptionPlanDto } from "@/core/contracts/domain";
import type { PaymentPartnerConfig } from "./PaymentCommissionDetailView";

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
}

function asStr(v: unknown): string {
  return typeof v === "string" ? v.trim() : v === null || v === undefined ? "" : String(v);
}

function asNum(v: unknown, fallback = 0): number {
  if (v === null || v === undefined || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function normalizeSubscriptionPlan(raw: unknown): SubscriptionPlanDto {
  const o = asRecord(raw);
  const planName = asStr(o.planName ?? o.display_name ?? o.displayName ?? o.plan_code ?? "Plan");
  const tierRaw = asStr(o.tier ?? o.plan_code ?? o.planCode ?? planName).toLowerCase();
  const tier: SubscriptionPlanDto["tier"] =
    tierRaw === "silver" || tierRaw === "gold" || tierRaw === "platinum" ? tierRaw : "basic";

  const gracePeriodDays = asNum(o.gracePeriodDays ?? o.grace_period_days ?? o.gracePeriod ?? 0);
  const taxable = Boolean(o.taxable ?? true);
  const defaultVat = taxable ? asNum(o.VATRate ?? o.vat_rate ?? 13, 13) : 0;

  const rawPrices = Array.isArray(o.prices) ? o.prices : [];
  const prices = rawPrices.map((pRaw, idx) => {
    const p = asRecord(pRaw);
    const dur = asStr(p.duration ?? "annually");
    return {
      planPriceId: asNum(p.planPriceId ?? p.plan_price_id ?? p.id ?? idx + 1, idx + 1),
      duration: dur.charAt(0).toUpperCase() + dur.slice(1).replace(/_/g, " "),
      price: asNum(p.price ?? 0),
      VATRate: asNum(p.VATRate ?? p.vat_rate ?? defaultVat, defaultVat),
      taxable: typeof p.taxable === "boolean" ? p.taxable : taxable,
      gracePeriod: asNum(p.gracePeriod ?? p.grace_period_days ?? gracePeriodDays, gracePeriodDays),
    };
  });

  const features = Array.isArray(o.features)
    ? o.features.filter((f): f is string => typeof f === "string")
    : [];

  return {
    planId: asNum(o.planId ?? o.plan_id ?? o.id),
    planName,
    tier,
    description:
      asStr(o.description) ||
      `${planName} fleet subscription plan (${features.length} features included).`,
    features,
    prices,
  };
}

export function normalizePaymentPartner(raw: unknown): PaymentPartnerConfig {
  const o = asRecord(raw);
  const commTypeRaw = asStr(o.commissionType ?? o.commission_type ?? "percentage").toUpperCase();
  const commissionType: "PERCENTAGE" | "FLAT" =
    commTypeRaw === "FLAT" || commTypeRaw === "FIXED" ? "FLAT" : "PERCENTAGE";

  const rules = Array.isArray(o.commission_rules) ? o.commission_rules : [];
  const firstRule = rules.length > 0 ? asRecord(rules[0]) : {};
  const commissionValue = asNum(
    o.commissionValue ??
      o.commission_value ??
      firstRule.value ??
      firstRule.rate ??
      firstRule.commission_value ??
      0
  );

  const statusRaw = o.status;
  const status =
    typeof statusRaw === "boolean"
      ? statusRaw
      : asStr(statusRaw).toUpperCase() === "ACTIVE";

  return {
    paymentPartnerId: asNum(o.paymentPartnerId ?? o.payment_partner_id ?? o.id),
    partnerName: asStr(o.partnerName ?? o.name ?? "Payment Partner"),
    partnerType: asStr(o.partnerType ?? o.partner_type ?? "gateway").toUpperCase(),
    merchantId: asStr(o.merchantId ?? o.merchant_id ?? "—"),
    commissionType,
    commissionValue,
    applicationOn: asStr(o.applicationOn ?? o.application_on ?? "—"),
    remark: asStr(o.remark ?? o.description ?? ""),
    status,
  };
}
