import { describe, expect, it, vi } from "vitest";
import {
  normalizeDriver,
  normalizePlatformUser,
  normalizeShipper,
  normalizeVehicleOwner,
} from "@/features/users-roles/normalizers";
import {
  normalizeCheckpoint,
  normalizeShiftRequest,
  normalizeTrip,
  normalizeVehicle,
  normalizeVehicleCategory,
  normalizeVehicleLocation,
  normalizeVehicleType,
} from "@/features/fleet/api/fleetNormalizers";
import {
  normalizePaymentPartner,
  normalizeSubscriptionPlan,
} from "@/features/billing-refunds/billingNormalizers";

vi.mock("@/core/auth/bffSessionHelper", () => ({
  getAuthenticatedBffContext: vi.fn(async () => ({
    accessToken: "mock-token",
    session: {
      sid: "sid-1",
      profile: {
        user: {
          userId: 1,
          firstName: "Super",
          lastName: "Admin",
          email: "superadmin@lodbod.com",
          contactNumber: "9800000001",
          roles: [
            {
              roleId: 1,
              roleCode: "SUPER_ADMIN",
              roleName: "Super Admin",
              systemDefault: 1,
            },
          ],
          permissions: ["*"],
        },
      },
    },
  })),
}));

vi.mock("@/core/adapters/factory", () => ({
  getRestAdapter: vi.fn(() => ({
    request: vi.fn(async () => ({
      success: true,
      data: {
        summary: { active_users: 7, inactive_users: 1 },
        no_of_vehicles: { available: 3, in_job: 2, others: 1, total: 6 },
        delivery_rate: { total_requests: 10, on_time: 9, delayed: 1, on_time_rate: 90 },
      },
      error: null,
    })),
  })),
}));

import { loadDashboardData } from "@/core/auth/loadDashboard";

describe("users-roles normalizers", () => {
  it("normalizes live Rust driver payload", () => {
    const d = normalizeDriver({
      driverId: 1,
      userId: 7,
      firstName: "Test",
      middleName: null,
      lastName: "Driver",
      accountStatus: "ACTIVE",
      assignedVehicle: "Ba Pra-01-004-Kha-9104",
      assignedVehicleId: 12,
      bidAuthority: true,
      cancelledOrders: 0,
      blockedUntil: null,
      contactNumber: "9800000105",
      createdAt: "2026-12-27T09:47:05Z",
      email: "driver@lodbod.com",
      isActive: true,
      isApproved: true,
      licenseExpiryDate: "2029-01-01",
      licenseNumber: "DL-TEST-0001",
      ownerFirstName: "Test",
      ownerLastName: "Owner",
      tqmsId: "TQ-1",
      vehicleOwnerId: 1,
    });

    expect(d.fullName).toBe("Test Driver");
    expect(d.vehicleOwnerName).toBe("Test Owner");
    expect(d.assignedVehicleNumber).toBe("Ba Pra-01-004-Kha-9104");
    expect(d.bidAuthority).toBe(true);
    expect(d.licenseExpiry).toBe("2029-01-01");
    expect(d.tqmsStatus).toBe("VERIFIED");
    expect(d.status).toBe("ACTIVE");
  });

  it("normalizes live Rust shipper payload", () => {
    const s = normalizeShipper({
      shipperId: 1,
      userId: 4,
      companyName: null,
      firstName: "Test",
      lastName: "Shipper",
      contactNumber: "9800000102",
      email: "shipper@lodbod.com",
      accountStatus: "ACTIVE",
      isApproved: true,
      tripAccess: true,
      shipperCategory: "INDIVIDUAL",
      createdAt: "2026-12-27T09:47:05Z",
    });

    expect(s.companyName).toBe("Test Shipper");
    expect(s.contactPersonName).toBe("Test Shipper");
    expect(s.tripAccess).toBe(true);
    expect(s.status).toBe("ACTIVE");
  });

  it("normalizes live Rust vehicle owner payload", () => {
    const o = normalizeVehicleOwner({
      vehicleOwnerId: 2,
      userId: 8,
      companyName: null,
      firstName: "User",
      lastName: "",
      contactNumber: "9808572753",
      email: "owner@example.com",
      accountStatus: "SIGN_UP",
      isActive: true,
      isApproved: false,
      vehicleCount: 4,
      bidCount: 11,
      point: 250,
      tqmsId: null,
      createdAt: "2026-12-27T11:11:09Z",
    });

    expect(o.fullName).toBe("User");
    expect(o.totalVehicles).toBe(4);
    expect(o.completedBids).toBe(11);
    expect(o.pointsBalance).toBe(250);
    expect(o.status).toBe("PENDING");
    expect(o.tqmsVerified).toBe(false);
  });

  it("normalizes live Rust platform admin payload with string roles", () => {
    const u = normalizePlatformUser({
      userId: 3,
      firstName: "Platform",
      lastName: "Admin",
      email: "admin@lodbod.com",
      contactNumber: "9800000101",
      accountStatus: "ACTIVE",
      isApproved: true,
      point: 10,
      roles: ["PLATFORM_ADMIN"],
      createdAt: "2026-12-27T09:47:05Z",
    });

    expect(u.roles).toHaveLength(1);
    expect(u.roles[0].roleCode).toBe("PLATFORM_ADMIN");
    expect(u.roles[0].roleName).toBe("Platform Admin");
    expect(u.points).toBe(10);
  });
});

describe("fleet normalizers", () => {
  it("normalizes snake_case vehicle category and type", () => {
    const cat = normalizeVehicleCategory({
      vehicle_category_id: 1,
      name: "Truck",
      description: "Heavy goods trucks",
      is_active: true,
      created_at: "2026-12-25T10:58:03Z",
    });
    expect(cat.vehicleCategoryId).toBe(1);
    expect(cat.status).toBe("ACTIVE");

    const vt = normalizeVehicleType({
      vehicle_type_id: 1,
      vehicle_category_id: 1,
      name: "10-Wheeler Truck",
      capacity_ton: "18.00",
      is_active: false,
      vehicle_category: { vehicle_category_id: 1, name: "Truck" },
    });
    expect(vt.vehicleTypeId).toBe(1);
    expect(vt.categoryName).toBe("Truck");
    expect(vt.capacity).toBe(18);
    expect(vt.unitName).toBe("Ton");
    expect(vt.status).toBe("INACTIVE");
  });

  it("normalizes snake_case vehicle, trip, shift request, checkpoint, and location", () => {
    const v = normalizeVehicle({
      vehicle_id: 9,
      vehicle_number: "Ba Pra-01-004-Kha-9104",
      plate_type: "PROVINCIAL",
      capacity_ton: 18,
      is_approved: true,
      vehicle_status: "park",
      plan_name: "Gold",
      sthaniya_name: "Kathmandu",
    });
    expect(v.vehicleId).toBe(9);
    expect(v.approvalStatus).toBe("APPROVED");
    expect(v.subscriptionPlanName).toBe("Gold");
    expect(v.sthaniyaName).toBe("Kathmandu");

    const trip = normalizeTrip({
      trip_id: 15,
      trip_code: "TRP-15",
      vehicle_number: "Ba Pra-01-004-Kha-9104",
      driver_name: "Ram",
      pickup_location: "Birgunj",
      delivery_location: "Kathmandu",
      trip_status: "en_route",
      created_by: "Admin",
    });
    expect(trip.tripId).toBe(15);
    expect(trip.status).toBe("en_route");
    expect(trip.createdByName).toBe("Admin");

    const shift = normalizeShiftRequest({
      vehicle_change_request_id: 4,
      trip_id: 15,
      current_vehicle_number: "A",
      requested_vehicle_number: "B",
      vehicle_owner_name: "Narayani",
      reason: "Breakdown",
      status: "pending",
    });
    expect(shift.shiftRequestId).toBe(4);
    expect(shift.vehicleOwnerName).toBe("Narayani");
    expect(shift.status).toBe("PENDING");

    const cp = normalizeCheckpoint({
      virtual_checkpoint_id: 2,
      checkpoint_name: "Nagdhunga",
      address: "Thankot",
      lat: 27.69,
      lng: 85.2,
      radius_meters: 500,
      is_active: true,
    });
    expect(cp.checkpointId).toBe(2);
    expect(cp.address).toBe("Thankot");
    expect(cp.radiusMeters).toBe(500);

    const loc = normalizeVehicleLocation({
      vehicle_id: 9,
      vehicle_number: "Ba Pra-01-004-Kha-9104",
      lat: 27.7,
      lng: 85.3,
      speed: 42,
      heading: 180,
      status: "en_route",
    });
    expect(loc.vehicleId).toBe(9);
    expect(loc.status).toBe("EN_ROUTE");
  });
});

describe("billing normalizers", () => {
  it("normalizes live Rust subscription plan and payment partner", () => {
    const plan = normalizeSubscriptionPlan({
      plan_id: 2,
      plan_code: "gold",
      display_name: "Gold",
      features: ["gps_map", "alerts"],
      grace_period_days: 7,
      is_active: true,
      taxable: true,
      prices: [
        {
          plan_price_id: 22,
          duration: "annually",
          price: "12000",
        },
      ],
    });
    expect(plan.planId).toBe(2);
    expect(plan.planName).toBe("Gold");
    expect(plan.tier).toBe("gold");
    expect(plan.prices[0].planPriceId).toBe(22);
    expect(plan.prices[0].price).toBe(12000);
    expect(plan.prices[0].VATRate).toBe(13);
    expect(plan.prices[0].gracePeriod).toBe(7);

    const partner = normalizePaymentPartner({
      payment_partner_id: 1,
      name: "Connect IPS",
      partner_type: "gateway",
      commission_type: "percentage",
      commission_rules: [{ value: 1.5 }],
      status: false,
    });
    expect(partner.paymentPartnerId).toBe(1);
    expect(partner.partnerName).toBe("Connect IPS");
    expect(partner.commissionType).toBe("PERCENTAGE");
    expect(partner.commissionValue).toBe(1.5);
    expect(partner.status).toBe(false);
  });
});

describe("loadDashboardData live Rust mapping", () => {
  it("maps summary, no_of_vehicles, and delivery_rate into KPIs and vehicleStatusBreakdown", async () => {
    const summary = await loadDashboardData();
    expect(summary).not.toBeNull();
    expect(summary?.kpis).toHaveLength(4);
    expect(summary?.kpis[0]).toMatchObject({ key: "active_users", value: 7 });
    expect(summary?.kpis[1]).toMatchObject({ key: "total_vehicles", value: 6 });
    expect(summary?.kpis[2]).toMatchObject({ key: "active_trips", value: 2 });
    expect(summary?.kpis[3]).toMatchObject({ key: "completed_delivery_rate", value: "90%" });
    expect(summary?.vehicleStatusBreakdown).toEqual([
      { label: "Available", count: 3 },
      { label: "In Job", count: 2 },
      { label: "Others", count: 1 },
    ]);
  });
});
