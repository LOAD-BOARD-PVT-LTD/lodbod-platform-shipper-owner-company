import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MockRestAdapter } from "@/core/adapters/mock/mockRestAdapter";
import { RustRestAdapter } from "@/core/adapters/rust/rustRestAdapter";
import { isAllowedPostmanEndpoint, POSTMAN_ENDPOINTS } from "@/core/contracts/postmanRegistry";
import {
  normalizePaymentPartner,
  normalizeSubscriptionPlan,
} from "@/features/billing-refunds/billingNormalizers";
import {
  buildPromotionPayload,
  normalizePromotion,
} from "@/features/promotions/promotionUtils";

const globalForMock = globalThis as Record<string, unknown>;

let savedMockState: unknown;
let hadMockState = false;
let savedEnv: NodeJS.ProcessEnv;

beforeEach(() => {
  hadMockState = "__lodbodMockState" in globalForMock;
  savedMockState = globalForMock.__lodbodMockState
    ? structuredClone(globalForMock.__lodbodMockState)
    : undefined;
  delete globalForMock.__lodbodMockState;
  savedEnv = { ...process.env };
});

afterEach(() => {
  if (hadMockState) {
    globalForMock.__lodbodMockState = savedMockState;
  } else {
    delete globalForMock.__lodbodMockState;
  }
  process.env = savedEnv;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Domain 8 — billingNormalizers.ts", () => {
  describe("normalizeSubscriptionPlan", () => {
    it("defaults VAT to 13% when taxable is true and respects explicit VATRate overrides", () => {
      const taxablePlan = normalizeSubscriptionPlan({
        plan_id: 3,
        plan_code: "platinum",
        display_name: "Platinum",
        grace_period_days: 15,
        taxable: true,
        features: ["Live GPS", 99, null, "TQMS Sync"],
        prices: [
          { plan_price_id: 301, duration: "annually", price: 65000 },
          { plan_price_id: 302, duration: "one_month", price: "6500", VATRate: 10, gracePeriod: 5 },
          { plan_price_id: 303, duration: "quarterly", price: 18000, taxable: false, vat_rate: 0 },
        ],
      });

      expect(taxablePlan.planId).toBe(3);
      expect(taxablePlan.planName).toBe("Platinum");
      expect(taxablePlan.tier).toBe("platinum");
      expect(taxablePlan.features).toEqual(["Live GPS", "TQMS Sync"]);
      expect(taxablePlan.prices).toEqual([
        {
          planPriceId: 301,
          duration: "Annually",
          price: 65000,
          VATRate: 13,
          taxable: true,
          gracePeriod: 15,
        },
        {
          planPriceId: 302,
          duration: "One month",
          price: 6500,
          VATRate: 10,
          taxable: true,
          gracePeriod: 5,
        },
        {
          planPriceId: 303,
          duration: "Quarterly",
          price: 18000,
          VATRate: 0,
          taxable: false,
          gracePeriod: 15,
        },
      ]);

      const planOverride = normalizeSubscriptionPlan({
        planId: 4,
        planName: "Silver",
        VATRate: 15,
        taxable: true,
        prices: [{ id: 1, duration: "monthly", price: 2000 }],
      });
      expect(planOverride.tier).toBe("silver");
      expect(planOverride.prices[0]).toMatchObject({
        planPriceId: 1,
        duration: "Monthly",
        VATRate: 15,
      });
    });

    it("forces VATRate to 0% when taxable is false and handles empty/unknown tiers", () => {
      const taxExempt = normalizeSubscriptionPlan({
        planId: 5,
        planName: "Enterprise Custom",
        taxable: false,
        VATRate: 13, // ignored when outer taxable is false
        prices: [{ duration: "semi_annually", price: 20000 }],
      });

      expect(taxExempt.tier).toBe("basic");
      expect(taxExempt.prices[0]).toMatchObject({
        planPriceId: 1,
        duration: "Semi annually",
        price: 20000,
        VATRate: 0,
        taxable: false,
        gracePeriod: 0,
      });

      const empty = normalizeSubscriptionPlan(null);
      expect(empty).toEqual({
        planId: 0,
        planName: "Plan",
        tier: "basic",
        description: "Plan fleet subscription plan (0 features included).",
        features: [],
        prices: [],
      });
    });
  });

  describe("normalizePaymentPartner", () => {
    it("normalizes FLAT vs FIXED vs PERCENTAGE, boolean/string status & nested commission_rules", () => {
      const flat = normalizePaymentPartner({
        payment_partner_id: 2,
        name: "Nepal Pay",
        partner_type: "qr_and_gateway",
        merchant_id: "NPAY-402",
        commission_type: "FIXED",
        commission_rules: [{ rate: 150 }],
        application_on: "2026-01-15",
        description: "Flat gateway fee",
        status: "ACTIVE",
      });

      expect(flat).toEqual({
        paymentPartnerId: 2,
        partnerName: "Nepal Pay",
        partnerType: "QR_AND_GATEWAY",
        merchantId: "NPAY-402",
        commissionType: "FLAT",
        commissionValue: 150,
        applicationOn: "2026-01-15",
        remark: "Flat gateway fee",
        status: true,
      });

      const flatLower = normalizePaymentPartner({ commissionType: "flat", status: "active" });
      expect(flatLower.commissionType).toBe("FLAT");
      expect(flatLower.status).toBe(true);

      const inactiveStr = normalizePaymentPartner({
        commission_type: "percentage",
        commission_rules: [{ commission_value: 2.25 }],
        status: "INACTIVE",
      });
      expect(inactiveStr.commissionType).toBe("PERCENTAGE");
      expect(inactiveStr.commissionValue).toBe(2.25);
      expect(inactiveStr.status).toBe(false);

      const boolStatus = normalizePaymentPartner({
        paymentPartnerId: 1,
        partnerName: "Connect IPS",
        commissionType: "PERCENTAGE",
        commissionValue: 1.5,
        status: false,
      });
      expect(boolStatus.status).toBe(false);
      expect(boolStatus.commissionValue).toBe(1.5);
    });

    it("handles missing/null/partial fields safely", () => {
      expect(normalizePaymentPartner(undefined)).toEqual({
        paymentPartnerId: 0,
        partnerName: "Payment Partner",
        partnerType: "GATEWAY",
        merchantId: "—",
        commissionType: "PERCENTAGE",
        commissionValue: 0,
        applicationOn: "—",
        remark: "",
        status: false,
      });
    });
  });
});

describe("Domain 8 — promotionUtils.ts", () => {
  describe("normalizePromotion", () => {
    it("normalizes flat snake_case, nested promotion + user/company & comma-delimited arrays", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-12-29T10:00:00Z"));

      const nested = normalizePromotion({
        id: 77,
        promotion: {
          promotionId: 12,
          code: "WINTER15",
          promotionName: "Winter Rebate",
          promotionType: "percent",
          discountValue: 15,
          maxDiscountAmount: 2500,
          minTransactionAmount: 10000,
          usageLimitType: "multiple",
          appliedTo: "subscription_fee, transaction_fee",
          notifyThrow: "notification, sms",
          startDate: "2026-12-01T00:00:00Z",
          endDate: "2027-02-28T23:59:59Z",
          isActive: true,
        },
        perUserLimit: 3,
        usedCount: 9,
        discountAmount: 1200,
        usedAt: "2026-12-20T14:00:00Z",
        user: {
          firstName: "Sita",
          lastName: "Shrestha",
          contactNumber: "9801000002",
          company: { companyName: "Himalayan Cement" },
        },
      });

      expect(nested).toEqual({
        promotionId: 12,
        code: "WINTER15",
        title: "Winter Rebate",
        discountType: "PERCENTAGE",
        discountValue: 15,
        maxDiscount: 2500,
        minOrderAmount: 10000,
        validFrom: "2026-12-01",
        validTo: "2027-02-28",
        usageLimit: 3,
        usedCount: 9,
        status: "ACTIVE",
        usageLimitType: "multiple",
        perUserLimit: 3,
        appliedTo: ["subscription_fee", "transaction_fee"],
        notifyThrow: ["notification", "sms"],
        isActive: true,
        appliedBy: "Himalayan Cement",
        appliedUserContact: "9801000002",
        discountAmount: 1200,
        usedAt: "2026-12-20T14:00:00Z",
      });

      const flat = normalizePromotion({
        promotion_id: 19,
        code: "FLAT500",
        promotion_name: "Flat Rebate",
        promotion_type: "fixed_amount",
        discount_value: 500,
        usage_limit_type: "unlimited",
        start_date: "2026-11-01",
        end_date: "2026-12-01", // expired relative to 2026-12-29
        is_active: true,
      });
      expect(flat.discountType).toBe("FLAT");
      expect(flat.usageLimitType).toBe("unlimited");
      expect(flat.status).toBe("EXPIRED");

      const inactive = normalizePromotion({
        promotionId: 20,
        code: "OFFLINE",
        isActive: false,
        endDate: "2027-06-01",
      });
      expect(inactive.status).toBe("INACTIVE");
      expect(normalizePromotion(null)).toMatchObject({
        promotionId: 0,
        code: "",
        discountType: "PERCENTAGE",
        discountValue: 0,
        appliedTo: [],
        notifyThrow: [],
      });
    });
  });

  describe("buildPromotionPayload", () => {
    it("uppercases code, formats RFC3339 dates, and enforces conditional perUserLimit & maxDiscountAmount rules", () => {
      const multi = buildPromotionPayload({
        code: "  newyear2027 ",
        promotionName: " New Year Freight ",
        promotionType: "percentage",
        discountValue: 12,
        maxDiscountAmount: 4500,
        minTransactionAmount: 0,
        appliedTo: ["subscription_fee", ""],
        usageLimitType: "multiple",
        perUserLimit: 3.9,
        startDate: "2026-12-25",
        endDate: "2027-03-31",
        notifyThrow: ["sms", "email"],
        isActive: true,
      });

      expect(multi).toEqual({
        code: "NEWYEAR2027",
        promotionName: "New Year Freight",
        promotionType: "percentage",
        discountValue: 12,
        maxDiscountAmount: 4500,
        minTransactionAmount: 0,
        appliedTo: ["subscription_fee"],
        usageLimitType: "multiple",
        perUserLimit: 3,
        startDate: "2026-12-25T00:00:00Z",
        endDate: "2027-03-31T23:59:59Z",
        notifyThrow: ["sms", "email"],
        isActive: true,
      });

      // Omit perUserLimit when usageLimitType !== "multiple" or < 1, omit maxDiscountAmount when <= 0
      const single = buildPromotionPayload({
        code: "single100",
        promotionName: "Single Use",
        promotionType: "fixed_amount",
        discountValue: 1000,
        maxDiscountAmount: 0,
        minTransactionAmount: -5,
        usageLimitType: "single",
        perUserLimit: 5,
        startDate: "2026-12-25T08:30:00.000Z",
        endDate: null,
        isActive: false,
      });
      expect(single.code).toBe("SINGLE100");
      expect(single.promotionType).toBe("fixed_amount");
      expect(single.startDate).toBe("2026-12-25T08:30:00.000Z");
      expect(single.endDate).toBe("2027-03-31T23:59:59Z");
      expect("perUserLimit" in single).toBe(false);
      expect("maxDiscountAmount" in single).toBe(false);
      expect("minTransactionAmount" in single).toBe(false);

      const unlimited = buildPromotionPayload({
        code: "unlim",
        usageLimitType: "unlimited",
        perUserLimit: 10,
      });
      expect("perUserLimit" in unlimited).toBe(false);

      const multipleZeroLimit = buildPromotionPayload({
        code: "zero",
        usageLimitType: "multiple",
        perUserLimit: 0,
        maxDiscountAmount: -100,
      });
      expect("perUserLimit" in multipleZeroLimit).toBe(false);
      expect("maxDiscountAmount" in multipleZeroLimit).toBe(false);
    });
  });
});

describe("Domain 8 — MockRestAdapter & Postman Contract Flows", () => {
  const adapter = new MockRestAdapter();

  it("handles subscription plans, vehicle plan updates, payment status & policies", async () => {
    const plansRes = await adapter.request<unknown, unknown[]>("GET", "subscription/subscription-plans");
    expect(plansRes.success).toBe(true);
    expect(plansRes.data).toHaveLength(4);
    const normalized = plansRes.data!.map(normalizeSubscriptionPlan);
    expect(normalized.map((p) => p.tier)).toEqual(["basic", "silver", "gold", "platinum"]);

    const featuresRes = await adapter.request<unknown, unknown[]>("GET", "subscription/plan-features");
    expect(featuresRes.success).toBe(true);
    expect(featuresRes.data).toHaveLength(4);

    const priceRes = await adapter.request<unknown, unknown[]>("GET", "subscription/plan-price");
    expect(priceRes.success).toBe(true);
    expect(priceRes.data!.length).toBe(8);

    const updatePlan = await adapter.request("PUT", "subscription/plan/3", {
      body: { vehicleId: 501, planName: "Gold", planPriceId: 32, paymentMode: "CONNECT_IPS" },
    });
    expect(updatePlan.success).toBe(true);

    const updatePrice = await adapter.request("PUT", "subscription/plan-price/32", {
      body: { price: 42000, VATRate: 13 },
    });
    expect(updatePrice.success).toBe(true);

    const updateStatus = await adapter.request("PUT", "subscription/payment-status", {
      body: { vehicleId: 503, paymentStatus: "PAID" },
    });
    expect(updateStatus.success).toBe(true);

    const cancelSub = await adapter.request("PUT", "subscription/cancel-subscription/501", {
      body: { reason: "Fleet maintenance" },
    });
    expect(cancelSub.success).toBe(true);

    const polList = await adapter.request<unknown, unknown[]>("GET", "subscription/subscription-policy");
    expect(polList.success).toBe(true);
    expect(polList.data!.length).toBeGreaterThanOrEqual(1);

    const polPut = await adapter.request("PUT", "subscription/subscription-policy/1", {
      body: { refundPercentage: 75 },
    });
    expect(polPut.success).toBe(true);

    const remPut = await adapter.request("PUT", "subscription/expiry-reminder/1", {
      body: { daysBeforeExpiry: 14 },
    });
    expect(remPut.success).toBe(true);
    const remGet = await adapter.request<unknown, Array<{ daysBeforeExpiry: number }>>(
      "GET",
      "subscription/expiry-reminder"
    );
    expect(remGet.data?.[0]?.daysBeforeExpiry).toBe(14);
  });

  it("handles payment commissions, partner config, payment logs, validation & points", async () => {
    const allComm = await adapter.request<unknown, Array<{ paymentPartner: string }>>(
      "GET",
      "payment/commission-report"
    );
    expect(allComm.success).toBe(true);
    expect(allComm.data).toHaveLength(2);

    const cipsOnly = await adapter.request<unknown, Array<{ paymentPartner: string }>>(
      "GET",
      "payment/commission-report",
      { query: { paymentPartner: "Connect IPS" } }
    );
    expect(cipsOnly.data).toHaveLength(1);
    expect(cipsOnly.data?.[0]?.paymentPartner).toBe("Connect IPS");

    const partnersRes = await adapter.request("GET", "payment/payment-partners");
    expect(partnersRes.success).toBe(true);

    const partnerPut = await adapter.request("PUT", "payment/payment-partner/1", {
      body: { commissionType: "PERCENTAGE", commissionValue: 1.75 },
    });
    expect(partnerPut.success).toBe(true);

    const taxPut = await adapter.request<Record<string, unknown>, { taxRatePercent: number }>(
      "PUT",
      "payment/tax-rate",
      { body: { taxRatePercent: 15 } }
    );
    expect(taxPut.success).toBe(true);
    expect(taxPut.data?.taxRatePercent).toBe(15);

    // Payment logs by table (SP / TP / PP)
    const spLogs = await adapter.request<unknown, Array<{ paymentType: string; planName: string }>>(
      "GET",
      "payment/payment-log",
      { query: { table: "SP" } }
    );
    expect(spLogs.data?.every((r) => r.paymentType === "SUBSCRIPTION")).toBe(true);
    expect(spLogs.data?.[0]?.planName).toBe("Gold");

    const tpLogs = await adapter.request<unknown, Array<{ paymentType: string }>>(
      "GET",
      "payment/payment-log",
      { query: { table: "TP" } }
    );
    expect(tpLogs.data?.every((r) => r.paymentType === "TRANSACTION")).toBe(true);

    const ppLogs = await adapter.request<unknown, Array<{ paymentType: string; vehicleNumber: string }>>(
      "GET",
      "payment/payment-log",
      { query: { table: "PP" } }
    );
    expect(ppLogs.data?.every((r) => r.paymentType === "POINT_PURCHASE")).toBe(true);
    expect(ppLogs.data?.[0]?.vehicleNumber).toBe("—");

    const initPay = await adapter.request<Record<string, unknown>, { validationTraceId: string; status: string }>(
      "POST",
      "payment/initiate-payment",
      { body: { paymentType: "SUBSCRIPTION", partner: "CONNECT_IPS", amount: 4000 } }
    );
    expect(initPay.success).toBe(true);
    expect(initPay.data?.status).toBe("PENDING");

    const validRes = await adapter.request<unknown, { validationTraceId: string; status: string }>(
      "GET",
      "payment/creditor/validation",
      { query: { validationTraceId: "TRACE-2026-9999" } }
    );
    expect(validRes.success).toBe(true);
    expect(validRes.data?.validationTraceId).toBe("TRACE-2026-9999");
    expect(validRes.data?.status).toBe("COMPLETED");

    // Points & wallet
    const ptLedger = await adapter.request<unknown, Array<{ pointValue: number }>>(
      "GET",
      "payment/point/3"
    );
    expect(ptLedger.success).toBe(true);
    expect(ptLedger.data?.[0]?.pointValue).toBe(500);

    const buyPts = await adapter.request<Record<string, unknown>, { validationTraceId: string }>(
      "POST",
      "payment/point",
      { body: { points: 500, amount: 5000, partner: "CONNECT_IPS" } }
    );
    expect(buyPts.success).toBe(true);
    expect(buyPts.data?.validationTraceId).toBeTruthy();

    const refundablePts = await adapter.request("GET", "payment/refundable-point");
    expect(refundablePts.success).toBe(true);
  });

  it("handles order, subscription & point refund requests and admin review transitions", async () => {
    const orderRefunds = await adapter.request<unknown, Array<{ refundId: number; status: string }>>(
      "GET",
      "order/refund-request"
    );
    expect(orderRefunds.success).toBe(true);
    expect(orderRefunds.data?.length).toBeGreaterThanOrEqual(1);

    const subRefunds = await adapter.request("GET", "subscription/refund-request");
    expect(subRefunds.success).toBe(true);

    const pointRefundReq = await adapter.request<
      Record<string, unknown>,
      { refundId: number; refundType: string; amount: number; status: string }
    >("POST", "refund/point", {
      body: { points: 150, reason: "Unused points withdrawal" },
    });
    expect(pointRefundReq.success).toBe(true);
    expect(pointRefundReq.data?.refundType).toBe("POINT_REFUND");
    expect(pointRefundReq.data?.amount).toBe(1500);
    expect(pointRefundReq.data?.status).toBe("PENDING");

    const reviewOrder = await adapter.request("PUT", "order/refunds/review", {
      body: { refundId: 1, status: "APPROVED" },
    });
    expect(reviewOrder.success).toBe(true);

    const reviewSub = await adapter.request(
      "PUT",
      `subscription/refund/${pointRefundReq.data!.refundId}`,
      { body: { status: "REJECTED", declinedReason: "Minimum hold period active" } }
    );
    expect(reviewSub.success).toBe(true);

    const filteredPoint = await adapter.request<unknown, Array<{ refundId: number; status: string }>>(
      "GET",
      "payment/point-refund-request",
      { query: { refundType: "POINT_REFUND" } }
    );
    expect(filteredPoint.data?.[0]?.status).toBe("REJECTED");
  });

  it("handles promotions CRUD, status toggle, applied/applicable lists & validation", async () => {
    const list = await adapter.request<unknown, unknown[]>("GET", "promotion/promo-code");
    expect(list.success).toBe(true);
    expect(list.data).toHaveLength(2);

    const payload = buildPromotionPayload({
      code: "teej500",
      promotionName: "Teej Monsoon Offer",
      promotionType: "fixed_amount",
      discountValue: 500,
      minTransactionAmount: 15000,
      usageLimitType: "multiple",
      perUserLimit: 2,
      startDate: "2026-12-25",
      endDate: "2027-06-30",
      appliedTo: ["transaction_fee"],
      notifyThrow: ["notification"],
      isActive: true,
    });

    const created = await adapter.request<typeof payload, { promotionId: number }>(
      "POST",
      "promotion/promo-code",
      { body: payload }
    );
    expect(created.success).toBe(true);
    const promoId = created.data!.promotionId;

    const fetched = await adapter.request("GET", `promotion/promo-code/${promoId}`);
    expect(fetched.success).toBe(true);
    const normalized = normalizePromotion(fetched.data);
    expect(normalized).toMatchObject({
      promotionId: promoId,
      code: "TEEJ500",
      title: "Teej Monsoon Offer",
      discountType: "FLAT",
      discountValue: 500,
      status: "ACTIVE",
    });

    const toggleOff = await adapter.request("PUT", `promotion/promo-code/${promoId}`, {
      body: { isActive: false, status: "INACTIVE" },
    });
    expect(toggleOff.success).toBe(true);

    const afterToggle = await adapter.request("GET", `promotion/promo-code/${promoId}`);
    expect(normalizePromotion(afterToggle.data).status).toBe("INACTIVE");

    const notFound = await adapter.request("GET", "promotion/promo-code/99999");
    expect(notFound.success).toBe(false);
    expect(notFound.error?.code).toBe("NOT_FOUND");

    const applied = await adapter.request("GET", "promotion/applied-promo-codes");
    expect(applied.success).toBe(true);

    const applicable = await adapter.request("GET", "promotion/applicable-promo-codes");
    expect(applicable.success).toBe(true);

    const validatePromo = await adapter.request("POST", "promotion/validate-promo-code", {
      body: { code: "DASHAIN20", amount: 50000 },
    });
    expect(validatePromo.success).toBe(true);

    const sendPromo = await adapter.request("POST", `promotion/send-promo-code/${promoId}`, {
      body: { channels: ["notification"], audience: "ALL_USERS" },
    });
    expect(sendPromo.success).toBe(true);
  });

  it("verifies all Domain 8 endpoints align with Postman contract and RustRestAdapter rejects invalid paths", async () => {
    const domain8Endpoints: Array<["GET" | "POST" | "PUT", string]> = [
      ["GET", "subscription/subscription-plans"],
      ["GET", "subscription/plan-features"],
      ["GET", "subscription/plan-price"],
      ["PUT", "subscription/plan/1"],
      ["PUT", "subscription/plan-price/1"],
      ["PUT", "subscription/payment-status"],
      ["PUT", "subscription/cancel-subscription/1"],
      ["GET", "subscription/subscription-policy"],
      ["PUT", "subscription/subscription-policy/1"],
      ["GET", "subscription/expiry-reminder"],
      ["PUT", "subscription/expiry-reminder/1"],
      ["GET", "subscription/refund-request"],
      ["PUT", "subscription/refund/1"],
      ["GET", "order/refund-request"],
      ["PUT", "order/refunds/review"],
      ["GET", "payment/commission-report"],
      ["GET", "payment/payment-partners"],
      ["PUT", "payment/payment-partner/1"],
      ["PUT", "payment/payment-partner/status/1"],
      ["GET", "payment/payment-log"],
      ["POST", "payment/initiate-payment"],
      ["GET", "payment/creditor/validation"],
      ["GET", "payment/point/1"],
      ["POST", "payment/point"],
      ["GET", "payment/refundable-point"],
      ["POST", "payment/refund-request"],
      ["GET", "payment/point-refund-request"],
      ["POST", "payment/point-refund-request/1"],
      ["PUT", "payment/tax-rate"],
      ["GET", "promotion/promo-code"],
      ["POST", "promotion/promo-code"],
      ["GET", "promotion/promo-code/1"],
      ["PUT", "promotion/promo-code/1"],
      ["GET", "promotion/applied-promo-codes"],
      ["GET", "promotion/applicable-promo-codes"],
      ["POST", "promotion/send-promo-code/1"],
      ["POST", "promotion/validate-promo-code"],
    ];

    for (const [method, path] of domain8Endpoints) {
      expect(
        isAllowedPostmanEndpoint(method, path),
        `Expected Postman contract to allow ${method} /${path}`
      ).toBe(true);
    }

    const billingPatterns = new Set(
      POSTMAN_ENDPOINTS.filter((e) => !e.isWebhook).map((e) => `${e.method} ${e.pattern}`)
    );
    expect(billingPatterns.has("GET subscription/subscription-plans")).toBe(true);
    expect(billingPatterns.has("PUT subscription/refund/:param")).toBe(true);
    expect(billingPatterns.has("PUT order/refunds/review")).toBe(true);
    expect(billingPatterns.has("POST promotion/validate-promo-code")).toBe(true);

    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const rust = new RustRestAdapter();
    const invalid = await rust.request("GET", "subscription/plans");
    expect(invalid.success).toBe(false);
    expect(invalid.error?.code).toBe("CONTRACT_VIOLATION");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
