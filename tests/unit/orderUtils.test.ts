import { describe, expect, it } from "vitest";
import {
  extractListTotal,
  normalizeRequestOrderList,
  normalizeRequestOrderRow,
} from "@/features/orders/orderUtils";

describe("orderUtils normalizeRequestOrderRow", () => {
  it("maps nested production/Rust requestandorder rows into the 12-column schema", () => {
    const row = normalizeRequestOrderRow({
      vehicleSpecificationId: 501,
      orderId: 301,
      needNumber: "NEED-2026-009",
      requestNumber: "REQ-2026-014",
      vehicleType: { typeName: "12 Wheeler Truck" },
      locationSpecification: [
        {
          pickupLocation: [
            {
              streetAddress: "Kalanki Chowk",
              date: "2026-12-28T00:00:00Z",
              timeFrom: "09:00:00",
              timeTo: "12:00:00",
              administrativeDivision: {
                municipality: "Kathmandu Metropolitan City",
                district: "Kathmandu",
                state: "Bagmati",
              },
            },
          ],
          deliveryLocation: [
            {
              streetAddress: "Dry Port Road",
              date: "2026-12-29T00:00:00Z",
              timeFrom: "14:00:00",
              timeTo: "18:00:00",
              administrativeDivision: {
                municipality: "Birgunj Metropolitan City",
                district: "Parsa",
                state: "Madhesh",
              },
            },
          ],
        },
      ],
      createdRole: "SHIPPER",
      createdUser: "Sita Shrestha",
      weight: 18,
      unit: "Ton",
      bestBidPrice: 45000,
      orderType: "fixed_rate",
      noOfBids: 4,
      status: "bidding_in_progress",
    });

    expect(row.needNumber).toBe("NEED-2026-009");
    expect(row.requestNumber).toBe("REQ-2026-014");
    expect(row.vehicleTypeName).toBe("12 Wheeler Truck");
    expect(row.pickup).toBe("Kalanki Chowk, Kathmandu Metropolitan City, Kathmandu, Bagmati");
    expect(row.drop).toBe("Dry Port Road, Birgunj Metropolitan City, Parsa, Madhesh");
    expect(row.createdBy).toBe("SHIPPER (Sita Shrestha)");
    expect(row.weightLabel).toBe("18 Ton");
    expect(row.bestBidPrice).toBe(45000);
    expect(row.orderType).toBe("Fixed Rate");
    expect(row.noOfBids).toBe(4);
    expect(row.status).toBe("bidding_in_progress");
    expect(row.vehicleSpecificationId).toBe(501);
  });

  it("maps flat mock BidRequestDto and paginated Rust items envelope cleanly", () => {
    const payload = {
      items: [
        {
          bidRequestId: 77,
          orderId: 12,
          orderCode: "ORD-1012",
          shipperName: "Himal Cement",
          pickupLocation: "Hetauda",
          deliveryLocation: "Pokhara",
          vehicleTypeName: "10 Wheeler",
          weight: 15,
          unitName: "Ton",
          offerPrice: 38000,
          bidCount: 2,
          status: "NEW",
        },
      ],
      total: 1,
      page: 1,
      limit: 10,
      has_next: false,
    };

    const list = normalizeRequestOrderList(payload);
    expect(list).toHaveLength(1);
    expect(list[0].needNumber).toBe("ORD-1012");
    expect(list[0].requestNumber).toBe("REQ-77");
    expect(list[0].vehicleTypeName).toBe("10 Wheeler");
    expect(list[0].pickup).toBe("Hetauda");
    expect(list[0].drop).toBe("Pokhara");
    expect(list[0].createdBy).toBe("Himal Cement");
    expect(list[0].weightLabel).toBe("15 Ton");
    expect(list[0].bestBidPrice).toBe(38000);
    expect(list[0].orderType).toBe("Normal");
    expect(list[0].noOfBids).toBe(2);
    expect(extractListTotal(payload, 0)).toBe(1);
  });
});
