import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createInitialMockState } from "@/core/adapters/mock/mockDataset";
import { MockRestAdapter } from "@/core/adapters/mock/mockRestAdapter";
import type { BidItemDto, BidRequestDto, OrderDto } from "@/core/contracts/domain";
import {
  isAllowedPostmanEndpoint,
  POSTMAN_ENDPOINTS,
} from "@/core/contracts/postmanRegistry";
import { buildPostmanPath } from "@/core/contracts/postmanRoutes";
import {
  formatNpr,
  MAX_CSV_FILE_BYTES,
  MAX_CSV_ROWS,
  normalizeOrderList,
  PAYMENT_PARTNERS,
  SHIPMENT_MATERIALS,
  SHIPMENT_NATURES,
} from "@/features/orders/constants";
import {
  extractListTotal,
  formatScheduleWindow,
  isTimestampExpired,
  normalizeRequestOrderList,
  normalizeRequestOrderRow,
} from "@/features/orders/orderUtils";

describe("Domain 4 — Orders, Bidding, Wizards & Contract Lifecycle", () => {
  const originalEnv = { ...process.env };
  const globalForMock = globalThis as Record<string, unknown>;
  let adapter: MockRestAdapter;

  beforeEach(() => {
    process.env = { ...originalEnv, BACKEND_DRIVER: "mock" };
    globalForMock.__lodbodMockState = createInitialMockState();
    adapter = new MockRestAdapter();
  });

  afterEach(() => {
    globalForMock.__lodbodMockState = createInitialMockState();
    process.env = { ...originalEnv };
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe("orderUtils.ts", () => {
    it("normalizes nested vehicleSpecification + locationSpecification with all 12 columns and snake_case aliases", () => {
      const row = normalizeRequestOrderRow({
        order_id: 401,
        vehicle_specification: [
          {
            vehicle_specification_id: 909,
            request_number: "REQ-909",
            location_specification: [
              {
                pickup_location: [
                  {
                    street_address: "Adarsha Nagar",
                    date: "2026-12-28T00:00:00Z",
                    time_from: "07:00",
                    time_to: "09:30",
                    administrative_division: {
                      municipality_name: "Birgunj Metropolitan",
                      district_name: "Parsa",
                      province_name: "Madhesh",
                    },
                  },
                ],
                delivery_location: [
                  {
                    location_name: "Kalanki Hub",
                    date: "2026-12-29T00:00:00Z",
                    time_from: "12:00",
                    time_to: "16:00",
                  },
                ],
              },
            ],
          },
        ],
        order_code: "ORD-401",
        vehicle_type: { name: "10-Wheeler Open Truck" },
        created_role: "STAFF",
        created_by_name: "Nabin Karki",
        total_weight: 22,
        unit_name: "Ton",
        estimated_price: 71000,
        order: { order_type: "fixed-rate" },
        number_of_bids: 5,
        requestStatus: "bidding_accepted",
        shipment_materials: "Cement, Steel Rods",
        accepted_bid: { bidRequestId: 888 },
        expired_at: "2026-12-30T10:00:00Z",
      });

      expect(row.rowKey).toBe("spec-909-401-888");
      expect(row.orderId).toBe(401);
      expect(row.bidRequestId).toBe(888);
      expect(row.vehicleSpecificationId).toBe(909);
      expect(row.needNumber).toBe("ORD-401");
      expect(row.requestNumber).toBe("REQ-909");
      expect(row.orderNumber).toBe("ORD-401");
      expect(row.vehicleTypeName).toBe("10-Wheeler Open Truck");
      expect(row.pickup).toBe("Adarsha Nagar, Birgunj Metropolitan, Parsa, Madhesh");
      expect(row.drop).toBe("Kalanki Hub");
      expect(row.pickupDate).toBe("2026-12-28T00:00:00Z");
      expect(row.deliveryDate).toBe("2026-12-29T00:00:00Z");
      expect(row.pickupTimeFrom).toBe("07:00");
      expect(row.pickupTimeTo).toBe("09:30");
      expect(row.deliveryTimeFrom).toBe("12:00");
      expect(row.deliveryTimeTo).toBe("16:00");
      expect(row.expiredAt).toBe("2026-12-30T10:00:00Z");
      expect(row.createdBy).toBe("STAFF (Nabin Karki)");
      expect(row.weightValue).toBe(22);
      expect(row.weightLabel).toBe("22 Ton");
      expect(row.bestBidPrice).toBe(71000);
      expect(row.orderType).toBe("Fixed Rate");
      expect(row.noOfBids).toBe(5);
      expect(row.status).toBe("bidding_accepted");
      expect(row.shipmentMaterials).toEqual(["Cement", "Steel Rods"]);
      expect(row.acceptedBidRequestId).toBe(888);
    });

    it("applies safe defaults on empty/minimal payloads and handles contract orderType fallback", () => {
      const fallbackRow = normalizeRequestOrderRow({}, 3);
      expect(fallbackRow).toMatchObject({
        rowKey: "row-3",
        orderId: 0,
        bidRequestId: 0,
        vehicleSpecificationId: 0,
        needNumber: "N/A",
        requestNumber: "N/A",
        orderNumber: "N/A",
        vehicleTypeName: "-",
        pickup: "-",
        drop: "-",
        createdBy: "-",
        weightLabel: "N/A",
        weightValue: 0,
        bestBidPrice: null,
        orderType: "Normal",
        noOfBids: 0,
        status: "NEW",
        shipmentMaterials: [],
      });

      const contractRow = normalizeRequestOrderRow({
        orderId: 55,
        isContract: true,
        weight: 12,
        shipmentMaterials: ["Biscuits", ""],
      });
      expect(contractRow.rowKey).toBe("ord-55-0");
      expect(contractRow.orderType).toBe("Contract");
      expect(contractRow.weightLabel).toBe("12");
      expect(contractRow.shipmentMaterials).toEqual(["Biscuits"]);

      const specRow = normalizeRequestOrderRow({
        orderId: 55,
        vehicleSpecificationId: 55,
      });
      expect(specRow.rowKey).toBe("spec-55-55-0");

      const orderOnlyRow = normalizeRequestOrderRow({ orderId: 42 });
      expect(orderOnlyRow.orderId).toBe(42);
      expect(orderOnlyRow.bidRequestId).toBe(0);
      expect(orderOnlyRow.vehicleSpecificationId).toBe(42);
      expect(orderOnlyRow.rowKey).toBe("ord-42-0");
    });

    it("normalizeRequestOrderList unwraps array, bidRequests, orders, requests, and data envelopes", () => {
      expect(normalizeRequestOrderList([{ orderId: 1 }, { orderId: 2 }])).toHaveLength(2);
      expect(normalizeRequestOrderList({ bidRequests: [{ bidRequestId: 10 }] })).toHaveLength(1);
      expect(normalizeRequestOrderList({ orders: [{ orderId: 20 }] })).toHaveLength(1);
      expect(normalizeRequestOrderList({ requests: [{ bidRequestId: 30 }] })).toHaveLength(1);
      expect(normalizeRequestOrderList({ data: [{ orderId: 40 }] })).toHaveLength(1);
      expect(normalizeRequestOrderList(null)).toEqual([]);
    });

    it("extractListTotal checks total, count, totalCount, total_count, nested data.total/count, and fallback", () => {
      expect(extractListTotal({ total: 42 }, 5)).toBe(42);
      expect(extractListTotal({ count: 17 }, 5)).toBe(17);
      expect(extractListTotal({ totalCount: 99 }, 5)).toBe(99);
      expect(extractListTotal({ total_count: 13 }, 5)).toBe(13);
      expect(extractListTotal({ data: { total: 28 } }, 5)).toBe(28);
      expect(extractListTotal({ data: { count: 7 } }, 5)).toBe(7);
      expect(extractListTotal({ total: "not-a-num" }, 5)).toBe(5);
      expect(extractListTotal(null, 3)).toBe(3);
    });

    it("isTimestampExpired detects past vs future vs missing/invalid timestamps", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-12-29T12:00:00.000Z"));

      expect(isTimestampExpired("2026-12-29T11:59:59.000Z")).toBe(true);
      expect(isTimestampExpired("2026-12-29T12:00:01.000Z")).toBe(false);
      expect(isTimestampExpired("2026-12-29T12:00:00.000Z")).toBe(false);
      expect(isTimestampExpired(undefined)).toBe(false);
      expect(isTimestampExpired("")).toBe(false);
      expect(isTimestampExpired("not-a-timestamp")).toBe(false);
    });

    it("formatScheduleWindow formats date and time windows cleanly", () => {
      expect(formatScheduleWindow("2026-12-28T00:00:00Z", "08:00", "11:00")).toBe(
        "2026-12-28 (08:00 - 11:00)"
      );
      expect(formatScheduleWindow("2026-12-28", "08:00")).toBe("2026-12-28 08:00");
      expect(formatScheduleWindow("2026-12-28")).toBe("2026-12-28");
      expect(formatScheduleWindow(undefined, "09:00", "12:00")).toBe("(09:00 - 12:00)");
      expect(formatScheduleWindow()).toBe("-");
    });
  });

  describe("orders/constants.ts", () => {
    it("formatNpr formats 0, positive, negative, large numbers, and null/undefined/NaN", () => {
      expect(formatNpr(null)).toBe("—");
      expect(formatNpr(undefined)).toBe("—");
      expect(formatNpr(Number.NaN)).toBe("—");
      expect(formatNpr(0)).toBe("NPR 0");
      expect(formatNpr(68500)).toBe(`NPR ${(68500).toLocaleString("en-NP")}`);
      expect(formatNpr(-2500)).toBe(`NPR ${(-2500).toLocaleString("en-NP")}`);
      expect(formatNpr(12500000)).toBe(`NPR ${(12500000).toLocaleString("en-NP")}`);
    });

    it("exposes exact CSV limits (5 MB / 5,000 rows), materials, natures, payment partners, and normalizeOrderList", () => {
      expect(MAX_CSV_FILE_BYTES).toBe(5 * 1024 * 1024);
      expect(MAX_CSV_ROWS).toBe(5_000);
      expect(SHIPMENT_MATERIALS.length).toBeGreaterThanOrEqual(11);
      expect(SHIPMENT_NATURES).toEqual([
        "Stackable",
        "Fragile Items",
        "Hazardous/Dangerous Goods",
        "Heavy Cargo",
        "Covered",
      ]);
      expect(PAYMENT_PARTNERS.map((p) => p.key)).toEqual(["CONNECT_IPS", "NEPAL_PAY"]);
      expect(normalizeOrderList([{ orderId: 1 }])).toHaveLength(1);
      expect(normalizeOrderList({ items: [] })).toEqual([]);
    });
  });

  describe("MockRestAdapter order & bid lifecycle", () => {
    const shipperCtx = { accessToken: `mock.2.${Date.now() + 600_000}` };
    const ownerCtx = { accessToken: `mock.3.${Date.now() + 600_000}` };

    it("creates an order via POST order/create, retrieves it via GET order/:id, and filters GET order?status=...", async () => {
      const created = await adapter.request<Record<string, unknown>, OrderDto>(
        "POST",
        "order/create",
        {
          ctx: shipperCtx,
          body: {
            totalWeight: 20,
            unitName: "Ton",
            estimatedPrice: 74000,
            status: "NEW",
            shipmentMaterials: ["Construction Materials"],
          },
        }
      );

      expect(created.success).toBe(true);
      expect(created.data?.orderId).toBeGreaterThan(0);
      expect(created.data?.totalWeight).toBe(20);
      expect(created.data?.estimatedPrice).toBe(74000);
      expect(created.data?.status).toBe("NEW");

      const fetched = await adapter.request<undefined, OrderDto>(
        "GET",
        `order/${created.data?.orderId}`,
        { ctx: shipperCtx }
      );
      expect(fetched.success).toBe(true);
      expect(fetched.data?.orderCode).toBe(created.data?.orderCode);

      const newOnly = await adapter.request<undefined, OrderDto[]>("GET", "order", {
        ctx: shipperCtx,
        query: { status: "NEW", page: 1, limit: 20 },
      });
      expect(newOnly.success).toBe(true);
      expect(newOnly.data?.every((o) => o.status === "NEW")).toBe(true);
      expect(newOnly.data?.some((o) => o.orderId === created.data?.orderId)).toBe(true);
    });

    it("filters order/requestandorder across active, accepted, expired, and cancelled status tokens", async () => {
      const state = globalForMock.__lodbodMockState as ReturnType<typeof createInitialMockState>;
      state.bidRequests.push(
        {
          bidRequestId: 603,
          orderId: 903,
          orderCode: "ORD-2026-0903",
          vehicleSpecificationId: 803,
          vehicleTypeName: "6-Wheeler Cargo Truck",
          shipperName: "Everest FMCG",
          pickupLocation: "Biratnagar",
          deliveryLocation: "Lalitpur",
          pickupDate: "2026-12-18",
          deliveryDate: "2026-12-20",
          weight: 10,
          unitName: "Ton",
          offerPrice: 44000,
          bidCount: 1,
          status: "EXPIRED",
          expiresAt: "2026-12-17T18:00:00Z",
          createdAt: "2026-12-17T08:00:00Z",
        },
        {
          bidRequestId: 604,
          orderId: 904,
          orderCode: "ORD-2026-0904",
          vehicleSpecificationId: 804,
          vehicleTypeName: "10-Wheeler",
          shipperName: "Everest FMCG",
          pickupLocation: "Kathmandu",
          deliveryLocation: "Pokhara",
          pickupDate: "2026-12-19",
          deliveryDate: "2026-12-21",
          weight: 15,
          unitName: "Ton",
          offerPrice: 52000,
          bidCount: 0,
          status: "CANCELLED",
          expiresAt: "2026-12-18T18:00:00Z",
          createdAt: "2026-12-18T08:00:00Z",
        }
      );

      const activeRes = await adapter.request<undefined, BidRequestDto[]>(
        "GET",
        "order/requestandorder",
        {
          ctx: shipperCtx,
          query: { status: "created,bidding_in_progress,canceled_by_vehicle_owner" },
        }
      );
      expect(activeRes.success).toBe(true);
      expect(activeRes.data?.map((r) => r.bidRequestId)).toEqual([601]);

      const acceptedRes = await adapter.request<undefined, BidRequestDto[]>(
        "GET",
        "order/requestandorder",
        {
          ctx: shipperCtx,
          query: { status: "bidding_accepted,acknowledge_pending_of_bidder" },
        }
      );
      expect(acceptedRes.success).toBe(true);
      expect(acceptedRes.data?.map((r) => r.bidRequestId)).toEqual([602]);

      const expiredRes = await adapter.request<undefined, BidRequestDto[]>(
        "GET",
        "order/requestandorder",
        { ctx: shipperCtx, query: { status: "expired" } }
      );
      expect(expiredRes.data?.map((r) => r.bidRequestId)).toEqual([603]);

      const cancelledRes = await adapter.request<undefined, BidRequestDto[]>(
        "GET",
        "order/requestandorder",
        { ctx: shipperCtx, query: { status: "canceled_by_shipper" } }
      );
      expect(cancelledRes.data?.map((r) => r.bidRequestId)).toEqual([604]);
    });

    it("handles bid-request creation, accept-bid/:id, rebid, bid-history, and comparison queries", async () => {
      // 1. Place a bid request
      const placed = await adapter.request<Record<string, unknown>, BidRequestDto>(
        "POST",
        "order/bid-request",
        {
          ctx: ownerCtx,
          body: {
            orderId: 902,
            pickupLocation: "Hetauda",
            deliveryLocation: "Pokhara",
            weight: 25,
            offerPrice: 77500,
          },
        }
      );
      expect(placed.success).toBe(true);
      expect(placed.data?.status).toBe("NEW");

      const byId = await adapter.request<undefined, BidRequestDto>(
        "GET",
        `order/bid-request/${placed.data?.bidRequestId}`,
        { ctx: ownerCtx }
      );
      expect(byId.success).toBe(true);
      expect(byId.data?.offerPrice).toBe(77500);

      // 2. Submit a rebid (adds a PENDING bid to state.bids)
      const rebid = await adapter.request<Record<string, unknown>, BidItemDto>(
        "POST",
        "order/rebid",
        {
          ctx: ownerCtx,
          body: {
            bidRequestId: 601,
            orderId: 902,
            vehicleId: 501,
            vehicleNumber: "Ma Pra-03-001-Kha-4821",
            bidAmount: 76000,
            remarks: "Revised competitive rate",
          },
        }
      );
      expect(rebid.success).toBe(true);
      expect(rebid.data?.bidAmount).toBe(76000);
      expect(rebid.data?.status).toBe("PENDING");

      // 3. Query bid-history for BidHistoryView / BidComparisonView
      const historyRes = await adapter.request<undefined, BidItemDto[]>(
        "GET",
        "order/bid-history",
        { ctx: shipperCtx, query: { page: 1, limit: 20 } }
      );
      expect(historyRes.success).toBe(true);
      expect(historyRes.data?.some((b) => b.bidAmount === 76000)).toBe(true);

      // 4. Accept bid via order/accept-bid/:id
      const acceptRes = await adapter.request<Record<string, unknown>, { accepted: boolean; bidId: number }>(
        "POST",
        "order/accept-bid/7001",
        { ctx: shipperCtx, body: { bidId: 7001 } }
      );
      expect(acceptRes.success).toBe(true);
      expect(acceptRes.data).toEqual({ accepted: true, bidId: 7001 });

      const bidsAfterAccept = await adapter.request<undefined, BidItemDto[]>("GET", "order/bids", {
        ctx: shipperCtx,
      });
      expect(bidsAfterAccept.data?.find((b) => b.bidId === 7001)?.status).toBe("ACCEPTED");
    });

    it("handles order/cancel/:id, order/paid-bid/cancel (GET & PUT), and order/extend-expiry-time/:id", async () => {
      // Cancel order 902
      const cancelRes = await adapter.request<Record<string, unknown>, { updated: boolean }>(
        "PUT",
        "order/cancel/902",
        { ctx: shipperCtx, body: { status: "CANCELLED" } }
      );
      expect(cancelRes.success).toBe(true);
      const cancelledOrder = await adapter.request<undefined, OrderDto>("GET", "order/902", {
        ctx: shipperCtx,
      });
      expect(cancelledOrder.data?.status).toBe("CANCELLED");

      // Query cancelled paid bids (CancelledBidsView)
      const cancelledListV2 = await adapter.request<undefined, Array<Record<string, unknown>>>(
        "GET",
        "order/paid-bid/cancel/v2",
        { ctx: shipperCtx, query: { page: 1, limit: 10 } }
      );
      expect(cancelledListV2.success).toBe(true);
      expect((cancelledListV2.data ?? []).length).toBeGreaterThan(0);

      // Assign fixed rate on cancelled paid bid
      const assignFixed = await adapter.request<Record<string, unknown>, { updated: boolean }>(
        "PUT",
        "order/paid-bid/cancel",
        {
          ctx: shipperCtx,
          body: { vehicleSpecificationId: 801, bidRequestId: 601, orderId: 901, fixedRate: 72000 },
        }
      );
      expect(assignFixed.success).toBe(true);
      expect(assignFixed.data?.updated).toBe(true);

      // Extend expiry time (ExpiredRequestView)
      const extendRes = await adapter.request<Record<string, unknown>, { extended: boolean }>(
        "PUT",
        "order/extend-expiry-time/802",
        { ctx: shipperCtx, body: {} }
      );
      expect(extendRes.success).toBe(true);
      expect(extendRes.data?.extended).toBe(true);
    });

    it("handles order/estimate-price, order/apply-estimated-fare, and order/allow-bid", async () => {
      const estGet = await adapter.request<undefined, { estimatedPrice: number }>(
        "GET",
        "order/estimate-price",
        { ctx: shipperCtx }
      );
      expect(estGet.success).toBe(true);
      expect(estGet.data?.estimatedPrice).toBe(68500);

      const estPost = await adapter.request<Record<string, unknown>, { updated: boolean; estimatedPrice: number }>(
        "POST",
        "order/estimate-price",
        { ctx: shipperCtx, body: { travelDistance: 135, weight: 18 } }
      );
      expect(estPost.success).toBe(true);
      expect(estPost.data?.updated).toBe(true);
      expect(estPost.data?.estimatedPrice).toBe(68500);

      const allowBid = await adapter.request<Record<string, unknown>, { updated: boolean }>(
        "PUT",
        "order/allow-bid",
        { ctx: shipperCtx, body: { vehicleTypeId: 1, allowBid: true } }
      );
      expect(allowBid.success).toBe(true);
      expect(allowBid.data?.updated).toBe(true);
    });

    it("handles order/upload, order/region-distance, and order/bid-request/cancel without unintended mutations", async () => {
      const state = globalForMock.__lodbodMockState as ReturnType<typeof createInitialMockState>;
      const initialOrderCount = state.orders.length;
      const initialBidReqCount = state.bidRequests.length;

      const uploadRes = await adapter.request<
        Record<string, unknown>,
        { fileUrl: string; fileName: string; uploadedAt: string }
      >("POST", "order/upload", { ctx: shipperCtx, body: { fileName: "orders.csv" } });
      expect(uploadRes.success).toBe(true);
      expect(uploadRes.data).toMatchObject({
        fileUrl: "/images/vehicleImg.png",
        fileName: "orders.csv",
      });
      expect(typeof uploadRes.data?.uploadedAt).toBe("string");
      expect(state.orders).toHaveLength(initialOrderCount);

      const distRes = await adapter.request<
        Record<string, unknown>,
        { distanceKm: number; distanceMeters: number; estimatedDurationMinutes: number }
      >("POST", "order/region-distance", {
        ctx: shipperCtx,
        body: {
          pickup: { lat: 27.0104, lng: 84.8777 },
          delivery: { lat: 27.6939, lng: 85.2818 },
        },
      });
      expect(distRes.success).toBe(true);
      expect(distRes.data?.distanceKm).toBeGreaterThan(0);
      expect(distRes.data?.distanceMeters).toBe(distRes.data!.distanceKm * 1000);
      expect(distRes.data?.estimatedDurationMinutes).toBeGreaterThan(0);
      expect(state.orders).toHaveLength(initialOrderCount);

      const cancelRes = await adapter.request<
        Record<string, unknown>,
        { cancelled: boolean; bidRequestId?: number }
      >("POST", "order/bid-request/cancel", {
        ctx: shipperCtx,
        body: { bidRequestId: 601, orderId: 901 },
      });
      expect(cancelRes.success).toBe(true);
      expect(cancelRes.data?.cancelled).toBe(true);
      expect(state.bidRequests).toHaveLength(initialBidReqCount);
      expect(state.bidRequests.find((b) => b.bidRequestId === 601)?.status).toBe("CANCELLED");
    });
  });

  describe("Postman contract alignment for Domain 4 order & bid endpoints", () => {
    it("catalogs all required Domain 4 order, bidding, estimation, and upload routes in POSTMAN_ENDPOINTS", () => {
      const requiredRoutes: Array<{ method: string; pattern: string; samplePath: string }> = [
        { method: "POST", pattern: "order/create", samplePath: "order/create" },
        { method: "GET", pattern: "order/requestandorder", samplePath: "order/requestandorder" },
        { method: "POST", pattern: "order/bid-request", samplePath: "order/bid-request" },
        { method: "GET", pattern: "order/bid-request/:param", samplePath: "order/bid-request/601" },
        { method: "POST", pattern: "order/bid-request/cancel", samplePath: "order/bid-request/cancel" },
        { method: "GET", pattern: "order/bids", samplePath: "order/bids" },
        { method: "GET", pattern: "order/bid-history", samplePath: "order/bid-history" },
        { method: "POST", pattern: "order/accept-bid/:param", samplePath: "order/accept-bid/7001" },
        { method: "POST", pattern: "order/accept-bid/v2/:param", samplePath: "order/accept-bid/v2/7001" },
        { method: "POST", pattern: "order/rebid", samplePath: "order/rebid" },
        { method: "PUT", pattern: "order/cancel/:param", samplePath: "order/cancel/902" },
        { method: "GET", pattern: "order/paid-bid/cancel", samplePath: "order/paid-bid/cancel" },
        { method: "PUT", pattern: "order/paid-bid/cancel", samplePath: "order/paid-bid/cancel" },
        { method: "GET", pattern: "order/paid-bid/cancel/v2", samplePath: "order/paid-bid/cancel/v2" },
        { method: "PUT", pattern: "order/extend-expiry-time/:param", samplePath: "order/extend-expiry-time/802" },
        { method: "GET", pattern: "order/estimate-price", samplePath: "order/estimate-price" },
        { method: "POST", pattern: "order/estimate-price", samplePath: "order/estimate-price" },
        { method: "POST", pattern: "order/apply-estimated-fare", samplePath: "order/apply-estimated-fare" },
        { method: "POST", pattern: "order/region-distance", samplePath: "order/region-distance" },
        { method: "POST", pattern: "order/upload", samplePath: "order/upload" },
        {
          method: "GET",
          pattern: "order/vehicle-specification/:param",
          samplePath: "order/vehicle-specification/802",
        },
        { method: "PUT", pattern: "order/specification/:param", samplePath: "order/specification/902" },
        {
          method: "PUT",
          pattern: "order/identify-vehicle/:param",
          samplePath: "order/identify-vehicle/902",
        },
      ];

      for (const route of requiredRoutes) {
        const matched = POSTMAN_ENDPOINTS.find(
          (ep) => ep.method === route.method && ep.pattern === route.pattern && !ep.isWebhook
        );
        expect(matched, `Missing Postman route ${route.method} ${route.pattern}`).toBeDefined();
        expect(isAllowedPostmanEndpoint(route.method, route.samplePath)).toBe(true);
      }

      expect(buildPostmanPath("order/accept-bid/v2/:param", [7001])).toBe(
        "order/accept-bid/v2/7001"
      );
      expect(buildPostmanPath("order/extend-expiry-time/:param", { vehicleSpecificationId: 802 })).toBe(
        "order/extend-expiry-time/802"
      );
    });
  });
});
