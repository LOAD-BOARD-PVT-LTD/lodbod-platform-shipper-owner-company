import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockCookieMap = new Map<string, string>();

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    connection: async () => undefined,
  };
});

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = mockCookieMap.get(name);
      return value ? { name, value } : undefined;
    },
    set: (name: string, value: string) => {
      mockCookieMap.set(name, value);
    },
    delete: (name: string) => {
      mockCookieMap.delete(name);
    },
  }),
}));

import * as adapterFactory from "@/core/adapters/factory";
import { createInitialMockState, type MockState } from "@/core/adapters/mock/mockDataset";
import { MockRestAdapter } from "@/core/adapters/mock/mockRestAdapter";
import {
  createSessionRecord,
  SESSION_COOKIE_NAME,
  sessionStore,
} from "@/core/auth/session";
import { geoCache, makeGeoKey } from "@/core/cache/geoCache";
import type { UserProfile } from "@/core/contracts/auth";
import type {
  TripDto,
  VehicleCategory,
  VehicleDto,
  VehicleLocationPoint,
  VehicleShiftRequestDto,
  VehicleType,
  VirtualCheckpointDto,
} from "@/core/contracts/domain";
import { fleetApi } from "@/features/fleet/api/fleetApi";
import {
  normalizeCheckpoint,
  normalizeShiftRequest,
  normalizeTqmsUserRow,
  normalizeTrip,
  normalizeVehicle,
  normalizeVehicleCategory,
  normalizeVehicleLocation,
  normalizeVehicleType,
} from "@/features/fleet/api/fleetNormalizers";
import {
  loadShipmentTrackingInitialServer,
  loadTripDetailWithLabelsServer,
  loadTripsWithLabelsServer,
} from "@/features/fleet/server/tripServer";
import {
  EMBOSSED_STATES,
  formatDualDate,
  formatPlateParts,
  getExpiryHealth,
  NEPAL_PROVINCES,
  NEPAL_ZONES,
  normalizeVehicleNumber,
  PLATE_SYMBOLS,
} from "@/features/fleet/utils/plateNumber";

const globalForMock = globalThis as Record<string, unknown> & {
  __lodbodMockState?: MockState;
};

let savedMockState: MockState | undefined;
let savedEnv: NodeJS.ProcessEnv;
const createdSids: string[] = [];

function makeAdminProfile(userId = 1): UserProfile {
  return {
    user: {
      userId,
      firstName: "Fleet",
      lastName: "Admin",
      email: `fleet-admin-${userId}@lodbod.test`,
      contactNumber: "9801000012",
      isApproved: true,
      roles: [
        {
          roleId: 1,
          roleName: "Platform Admin",
          roleCode: "PLATFORM_ADMIN",
          systemDefault: 0,
        },
      ],
      permissions: ["vehicle:list_all", "trip:list_all", "tqms:list_all"],
    },
  };
}

describe("Domain 6 — Fleet (Vehicles, Plate Number, Normalizers, fleetApi, tripServer, TQMS)", () => {
  beforeEach(() => {
    savedEnv = { ...process.env };
    savedMockState = globalForMock.__lodbodMockState
      ? structuredClone(globalForMock.__lodbodMockState)
      : undefined;
    globalForMock.__lodbodMockState = createInitialMockState();
    geoCache.clear();
    mockCookieMap.clear();
    process.env.BACKEND_DRIVER = "mock";
  });

  afterEach(() => {
    while (createdSids.length > 0) {
      const sid = createdSids.pop();
      if (sid) sessionStore.delete(sid);
    }
    mockCookieMap.clear();
    geoCache.clear();
    if (savedMockState === undefined) {
      delete globalForMock.__lodbodMockState;
    } else {
      globalForMock.__lodbodMockState = savedMockState;
    }
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, savedEnv);
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe("plateNumber.ts", () => {
    it("formats PROVINCIAL, ZONAL, and EMBOSSED plate numbers and omits empty segments", () => {
      expect(NEPAL_PROVINCES).toHaveLength(7);
      expect(NEPAL_ZONES).toContain("BA");
      expect(PLATE_SYMBOLS).toContain("KHA");
      expect(EMBOSSED_STATES).toHaveLength(7);

      expect(
        formatPlateParts("PROVINCIAL", {
          province: "Ba Pra",
          registeredOffice: "01",
          lotNumber: "004",
          symbol: "Kha",
          number: "9104",
        })
      ).toBe("Ba Pra-01-004-Kha-9104");

      expect(
        formatPlateParts("PROVINCIAL", {
          province: "Ma Pra",
          lotNumber: "001",
          number: "4821",
        })
      ).toBe("Ma Pra-001-4821");

      expect(
        formatPlateParts("ZONAL", {
          zonalCode: "NA",
          lotNumber: "06",
          symbol: "KHA",
          number: "3319",
        })
      ).toBe("NA-06-KHA-3319");

      expect(
        formatPlateParts("EMBOSSED", {
          state: "State-3",
          vehicleTypeInPlate: "01",
          embossedVAIC: "KA",
          number: "7712",
        })
      ).toBe("State-3-01-KA-7712");

      expect(formatPlateParts("PROVINCIAL", {})).toBe("");
      expect(formatPlateParts("ZONAL", {})).toBe("");
      expect(formatPlateParts("EMBOSSED", { state: undefined, number: "" })).toBe("");
    });

    it("normalizes vehicle numbers by trimming, collapsing whitespace to hyphens, and uppercasing", () => {
      expect(normalizeVehicleNumber("  ba  pra 01  004 kha 9104 ")).toBe("BA-PRA-01-004-KHA-9104");
      expect(normalizeVehicleNumber("na\t06\nkha 3319")).toBe("NA-06-KHA-3319");
      expect(normalizeVehicleNumber("")).toBe("");
    });

    it("computes expiry health accurately across MISSING, invalid, EXPIRED, EXPIRING_SOON (<=30d), and VALID", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-12-15T10:30:00Z"));

      expect(getExpiryHealth(null)).toEqual({
        status: "MISSING",
        daysRemaining: null,
        label: "Not Set",
      });
      expect(getExpiryHealth(undefined).status).toBe("MISSING");
      expect(getExpiryHealth("").status).toBe("MISSING");

      expect(getExpiryHealth("not-a-valid-date")).toEqual({
        status: "MISSING",
        daysRemaining: null,
        label: "Invalid Date",
      });

      expect(getExpiryHealth("2026-12-14")).toEqual({
        status: "EXPIRED",
        daysRemaining: -1,
        label: "Expired (1d ago)",
      });

      expect(getExpiryHealth("2026-12-15")).toEqual({
        status: "EXPIRING_SOON",
        daysRemaining: 0,
        label: "Expiring in 0d",
      });

      expect(getExpiryHealth("2027-01-14")).toEqual({
        status: "EXPIRING_SOON",
        daysRemaining: 30,
        label: "Expiring in 30d",
      });

      expect(getExpiryHealth("2027-01-15")).toEqual({
        status: "VALID",
        daysRemaining: 31,
        label: "Valid (31d left)",
      });
    });

    it("formats dual AD/BS dates and handles missing/invalid values", () => {
      expect(formatDualDate(null)).toBe("—");
      expect(formatDualDate(undefined)).toBe("—");
      expect(formatDualDate("")).toBe("—");
      expect(formatDualDate("invalid-date-str")).toBe("invalid-date-str");

      const formatted = formatDualDate("2026-12-29T08:00:00Z");
      expect(formatted).toMatch(/^2026-12-29 \(\d{4}-\d{2}-\d{2} BS\)$/);
    });
  });

  describe("fleetNormalizers.ts", () => {
    it("normalizes vehicle categories and vehicle types with tiresNumber, capacity, and unit fallbacks", () => {
      const cat = normalizeVehicleCategory({
        vehicleCategoryId: 5,
        categoryName: "Container",
        description: "Sealed cargo",
        status: "DISABLED",
        imageUrl: "/cat.png",
        createdAt: "2026-12-01T00:00:00Z",
      });
      expect(cat).toEqual({
        vehicleCategoryId: 5,
        name: "Container",
        description: "Sealed cargo",
        status: "INACTIVE",
        image: "/cat.png",
        createdAt: "2026-12-01T00:00:00Z",
      });

      const vtCamel = normalizeVehicleType({
        vehicleTypeId: 12,
        typeName: "14-Wheeler",
        vehicleCategory: { vehicleCategoryId: 5, categoryName: "Container" },
        vehicleCapacityValue: "30",
        vehicleCapacityUnit: { unitId: 2, unitName: "MT" },
        dimensionUnit: { unitId: 9, name: "m" },
        axleCount: 4,
        tiresNumber: 14,
        length: 34,
        breadth: 8.5,
        height: 9,
        isActive: true,
      });
      expect(vtCamel).toMatchObject({
        vehicleTypeId: 12,
        name: "14-Wheeler",
        vehicleCategoryId: 5,
        categoryName: "Container",
        capacity: 30,
        unitId: 2,
        unitName: "MT",
        dimensionUnitId: 9,
        dimensionUnitName: "m",
        axleCount: 4,
        tireCount: 14,
        lengthFt: 34,
        widthFt: 8.5,
        heightFt: 9,
        status: "ACTIVE",
      });

      const vtSnake = normalizeVehicleType({
        id: 13,
        type_name: "Tipper",
        vehicleCategory: 2,
        capacity_ton: 12,
        no_of_tires: 6,
        length_ft: 20,
        width_ft: 7,
        height_ft: 6,
        status: "INACTIVE",
      });
      expect(vtSnake).toMatchObject({
        vehicleTypeId: 13,
        name: "Tipper",
        vehicleCategoryId: 2,
        capacity: 12,
        unitName: "Ton",
        tireCount: 6,
        status: "INACTIVE",
      });
    });

    it("normalizes vehicle with nested vehicleOwner[] (self-driver, beneficiary/paper, approvals), sthaniya, plateColor, and vehicleDocument", () => {
      const normalized = normalizeVehicle({
        vehicleId: 88,
        vehicleNumber: "Ba Pra-01-004-Kha-9104",
        plate_type: "zonal",
        plateColor: { plateColorId: 5, colorName: "Black" },
        vehicleType: {
          vehicleTypeId: 2,
          typeName: "12-Wheeler",
          tiresNumber: 12,
          vehicleCapacityValue: 25,
          vehicleCapacityUnit: { unitName: "MT" },
          vehicleCategory: { vehicleCategoryId: 1, name: "Heavy Truck" },
        },
        vehicleOwner: [
          {
            vehicleOwnerId: 201,
            userId: 3,
            ownerName: "Paper Co-Owner",
            contactNumber: "9801000010",
            ownerType: "PAPER",
            isMainPaperOwner: false,
            isDriver: false,
            vehicleApproval: "edit_requested",
            editRequestedNumber: "Ba Pra-01-004-Kha-9999",
          },
          {
            vehicleOwnerId: 202,
            userId: 4,
            ownerName: "Main Beneficiary",
            contactNumber: "9801000020",
            ownerType: "BENEFICIARY",
            isMainPaperOwner: true,
            isDriver: true,
            vehicleApproval: "accepted",
          },
        ],
        sthaniya: [
          { sthaniyaSanghId: 10, sthaniyaSanghName: "Kathmandu Metro" },
          { sthaniyaSanghId: 11, name: "Lalitpur Metro" },
        ],
        vehicleDocument: {
          bluebookExpiryDate: "2027-06-01",
          insurance: [{ expiryDate: "2027-07-01" }],
          routePermit: [{ expiryDate: "2027-08-01" }],
          checkPassDocument: { expiryDate: "2027-09-01" },
        },
        device: { imei: "IMEI-998877" },
        chasisNumber: "CHS-123",
        engineNumber: "ENG-456",
        modelNumber: "TATA-4018",
        tareWeight: 7.5,
        tqmsid: "TQMS-88",
        adminApproval: false,
        vehicleStatus: "en_route",
        createdAt: "2026-12-01T00:00:00Z",
      });

      expect(normalized).toMatchObject({
        vehicleId: 88,
        plateType: "ZONAL",
        plateColor: "Black",
        plateColorId: 5,
        vehicleTypeId: 2,
        vehicleTypeName: "12-Wheeler",
        vehicleCategoryId: 1,
        vehicleCategoryName: "Heavy Truck",
        vehicleOwnerId: 202,
        vehicleOwnerName: "Main Beneficiary",
        driverName: "Self Driver",
        capacity: 25,
        unitName: "MT",
        tireCount: 12,
        status: "EN_ROUTE",
        approvalStatus: "APPROVED",
        blueBookExpiry: "2027-06-01",
        insuranceExpiry: "2027-07-01",
        routePermitExpiry: "2027-08-01",
        fitnessExpiry: "2027-09-01",
        sthaniyaName: "Kathmandu Metro, Lalitpur Metro",
        sthaniyaList: ["Kathmandu Metro", "Lalitpur Metro"],
        sthaniyaIds: [10, 11],
        linkedWithSthaniya: true,
        gpsId: "IMEI-998877",
        chassisNumber: "CHS-123",
        engineNumber: "ENG-456",
        modelNo: "TATA-4018",
        tareWeight: 7.5,
        tqmsId: "TQMS-88",
        adminApproval: false,
      });
      expect(normalized.vehicleOwnerEntries).toHaveLength(2);
      expect(normalized.vehicleOwnerEntries?.[0]?.editRequestedNumber).toBe(
        "Ba Pra-01-004-Kha-9999"
      );

      // Invalid plateType & approvalStatus fallback safely
      const fallbackVeh = normalizeVehicle({
        vehicleId: 99,
        plateType: "UNKNOWN_TYPE",
        approvalStatus: "SOME_WEIRD_STATE",
        vehicleOwner: [{ vehicleApproval: "declined" }],
      });
      expect(fallbackVeh.plateType).toBe("PROVINCIAL");
      expect(fallbackVeh.approvalStatus).toBe("PENDING");

      const entryDeclined = normalizeVehicle({
        vehicleId: 100,
        vehicleOwner: [{ vehicleApproval: "declined" }],
      });
      expect(entryDeclined.approvalStatus).toBe("DECLINED");
    });

    it("normalizes trips with JSON-stringified locationFrom/locationTo, invalid JSON strings, nested trip, and status fallbacks", () => {
      const tJson = normalizeTrip({
        trip: {
          tripId: 710,
          tripNumber: "TRP-710",
          bidRequestId: 601,
          orderNumber: "ORD-601",
          vehicle: {
            vehicleId: 501,
            vehicleNumber: "Ma Pra-03-001-Kha-4821",
            vehicleType: { typeName: "10-Wheeler" },
          },
          driver: { driverId: 301, firstName: "Ram", lastName: "Thapa", contactNumber: "9800" },
          locationFrom: JSON.stringify({ location: "Birgunj", lat: 27.01, lng: 84.88 }),
          locationTo: JSON.stringify({ location: "Kathmandu", lat: 27.69, lng: 85.28 }),
          tripStatus: "resume_journey",
          createdUser: "Dispatcher",
          vehicleShift: [{ vehicleId: 502, vehicleNumber: "B", reason: "Swap" }],
          tripDocument: [{ docId: 1 }],
        },
        vehicleNumber: "Override-Plate-1",
      });

      expect(tJson).toMatchObject({
        tripId: 710,
        tripCode: "TRP-710",
        orderId: 601,
        orderCode: "ORD-601",
        vehicleId: 501,
        vehicleNumber: "Override-Plate-1",
        vehicleTypeName: "10-Wheeler",
        driverId: 301,
        driverName: "Ram Thapa",
        driverContact: "9800",
        pickupLocation: "Birgunj",
        pickupLabel: "Birgunj",
        pickupLat: 27.01,
        pickupLng: 84.88,
        deliveryLocation: "Kathmandu",
        deliveryLabel: "Kathmandu",
        deliveryLat: 27.69,
        deliveryLng: 85.28,
        status: "resume_journey",
        createdByName: "Dispatcher",
      });
      expect(tJson.vehicleShift).toHaveLength(1);
      expect(tJson.rawTripDocuments).toHaveLength(1);

      const tBadJson = normalizeTrip({
        tripId: 711,
        locationFrom: "Hetauda Raw String",
        locationTo: "{broken-json",
        status: "invalid_status",
      });
      expect(tBadJson.pickupLocation).toBe("Hetauda Raw String");
      expect(tBadJson.deliveryLocation).toBe("{broken-json");
      expect(tBadJson.status).toBe("created");
      expect(tBadJson.pickupLat).toBe(27.7172);
      expect(tBadJson.deliveryLng).toBe(85.4298);
    });

    it("normalizes shift requests, checkpoints, vehicle locations, and tqmsUserRow", () => {
      const sr = normalizeShiftRequest({
        vehicleChangeRequestId: 55,
        tripId: 701,
        previousVehicle: {
          vehicleNumber: "Ma Pra-03-001-Kha-4821",
          vehicleOwner: [
            { ownerType: "PAPER", ownerName: "Paper Owner" },
            { ownerType: "BENEFICIARY", ownerName: "Beneficiary Owner" },
          ],
        },
        requestedVehicleNumber: "Ba Pra-01-004-Kha-9104",
        requestedVehicleDetail: { vehicleStatus: "PARK" },
        status: "accepted",
        reason: "Engine check",
      });
      expect(sr).toMatchObject({
        shiftRequestId: 55,
        tripId: 701,
        tripCode: "TRP-701",
        currentVehicleNumber: "Ma Pra-03-001-Kha-4821",
        requestedVehicleNumber: "Ba Pra-01-004-Kha-9104",
        requestedBy: "Beneficiary Owner",
        vehicleOwnerName: "Beneficiary Owner",
        status: "APPROVED",
      });
      expect(sr.requestedVehicleDetail).toEqual({ vehicleStatus: "PARK" });

      const cpGeoJson = normalizeCheckpoint({
        virtualCheckpointId: 9,
        checkPointName: "Mugling",
        streetAddress: "Ward 2",
        address: { municipality: "Ichchhakamana", district: "Chitwan", state: "Bagmati" },
        location: { coordinates: [27.8533, 84.5608] },
        radius: 450,
        isActive: false,
      });
      expect(cpGeoJson).toMatchObject({
        checkpointId: 9,
        name: "Mugling",
        address: "Ward 2, Ichchhakamana, Chitwan, Bagmati",
        latitude: 27.8533,
        longitude: 84.5608,
        radiusMeters: 450,
        status: "INACTIVE",
      });

      const loc = normalizeVehicleLocation({
        vehicle_id: 501,
        vehicle_number: "Ba Pra-01",
        lat: 27.5,
        lon: 85.1,
        speed: 55,
        heading: 90,
        status: "en_route",
        trip_id: 701,
        trip_status: "en_route",
        location_reach: true,
      });
      expect(loc).toMatchObject({
        vehicleId: 501,
        vehicleNumber: "Ba Pra-01",
        latitude: 27.5,
        longitude: 85.1,
        speed: 55,
        status: "EN_ROUTE",
        tripId: 701,
        locationReach: true,
      });

      const tqmsRow = normalizeTqmsUserRow(
        {
          tqmsUserId: 90,
          tqmsVerified: true,
          user: {
            userId: 300,
            firstName: "Hari",
            middleName: "Bahadur",
            lastName: "Basnet",
            vehicleNumber: "NA-06-KHA-3319",
            contactNumber: "9811223344",
            email: "hari@lodbod.test",
            companyName: "Sagarmatha Logistics",
          },
          address: "Birgunj",
        },
        0
      );
      expect(tqmsRow).toMatchObject({
        id: 90,
        userId: 300,
        tqmsId: 90,
        vehicleNumber: "NA-06-KHA-3319",
        name: "Hari Bahadur Basnet",
        contactNumber: "9811223344",
        ownerType: "COMPANY",
        status: "APPROVED",
        email: "hari@lodbod.test",
        address: "Birgunj",
      });
    });
  });

  describe("fleetApi.ts", () => {
    it("checkVehicleNumberUnique handles blank input, upstream errors, exists, isUnique, available, and legacy { vehicle } flags", async () => {
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);

      // Whitespace short-circuits without fetch
      expect(await fleetApi.checkVehicleNumberUnique("   ")).toBe(true);
      expect(fetchMock).not.toHaveBeenCalled();

      const mockJson = (payload: unknown, status = 200) =>
        new Response(JSON.stringify(payload), {
          status,
          headers: { "content-type": "application/json" },
        });

      fetchMock
        .mockResolvedValueOnce(mockJson({ success: false, data: null, error: { code: "ERR", message: "fail" } }, 500))
        .mockResolvedValueOnce(mockJson({ success: true, data: { exists: true }, error: null }))
        .mockResolvedValueOnce(mockJson({ success: true, data: { exists: false }, error: null }))
        .mockResolvedValueOnce(mockJson({ success: true, data: { isUnique: false }, error: null }))
        .mockResolvedValueOnce(mockJson({ success: true, data: { available: false }, error: null }))
        .mockResolvedValueOnce(mockJson({ success: true, data: { vehicle: true }, error: null }))
        .mockResolvedValueOnce(mockJson({ success: true, data: { vehicle: false }, error: null }));

      expect(await fleetApi.checkVehicleNumberUnique("BA-1")).toBe(true); // fail-open on error
      expect(await fleetApi.checkVehicleNumberUnique("BA-2", 501)).toBe(false); // exists: true
      expect(await fleetApi.checkVehicleNumberUnique("BA-3")).toBe(true); // exists: false
      expect(await fleetApi.checkVehicleNumberUnique("BA-4")).toBe(false); // isUnique: false
      expect(await fleetApi.checkVehicleNumberUnique("BA-5")).toBe(false); // available: false
      expect(await fleetApi.checkVehicleNumberUnique("BA-6")).toBe(false); // legacy { vehicle: true } duplicate
      expect(await fleetApi.checkVehicleNumberUnique("BA-7")).toBe(true); // legacy { vehicle: false } unique

      const [, initWithExclude] = fetchMock.mock.calls[1] as [string, RequestInit];
      expect(JSON.parse(String(initWithExclude.body))).toEqual({
        vehicleNumber: "BA-2",
        vehicleId: 501,
      });
    });

    it("submitVehicleApproval sends mapped approvalStatus and optional edit/reason fields", async () => {
      const fetchMock = vi.fn().mockImplementation(async () =>
        new Response(JSON.stringify({ success: true, data: { updated: true }, error: null }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      );
      vi.stubGlobal("fetch", fetchMock);

      await fleetApi.submitVehicleApproval({ vehicleId: 503, action: "APPROVE" });
      await fleetApi.submitVehicleApproval({
        vehicleId: 503,
        action: "REJECT",
        reason: "Blurry bluebook",
      });
      await fleetApi.submitVehicleApproval({
        vehicleId: 503,
        action: "EDIT_REQUEST",
        reason: "Fix plate number",
        requestedVehicleNumber: "NA-06-KHA-3320",
        contactNumber: "9801000003",
      });

      const body0 = JSON.parse(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body));
      expect(body0).toMatchObject({
        vehicleId: 503,
        action: "APPROVE",
        approvalStatus: "APPROVED",
        status: "approved",
      });

      const body1 = JSON.parse(String((fetchMock.mock.calls[1] as [string, RequestInit])[1].body));
      expect(body1).toMatchObject({
        vehicleId: 503,
        action: "REJECT",
        approvalStatus: "REJECTED",
        status: "rejected",
        reason: "Blurry bluebook",
        reviewReason: "Blurry bluebook",
      });

      const body2 = JSON.parse(String((fetchMock.mock.calls[2] as [string, RequestInit])[1].body));
      expect(body2).toMatchObject({
        vehicleId: 503,
        action: "EDIT_REQUEST",
        approvalStatus: "EDIT_REQUESTED",
        status: "edit_requested",
        vehicleNumber: "NA-06-KHA-3320",
        editRequestedNumber: "NA-06-KHA-3320",
        contactNumber: "9801000003",
      });
    });

    it("submitVehicleChangeRequest routes OWN with requestedVehicleId to trip/vehicle-shift and OTHERS to trip/vehicle-change", async () => {
      const fetchMock = vi.fn().mockImplementation(async () =>
        new Response(JSON.stringify({ success: true, data: { shiftRequestId: 1 }, error: null }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      );
      vi.stubGlobal("fetch", fetchMock);

      await fleetApi.submitVehicleChangeRequest(701, {
        tripCode: "TRP-701",
        currentVehicleNumber: "A",
        requestedVehicleNumber: "B",
        requestedVehicleId: 502,
        reason: "Own fleet swap",
        shiftType: "OWN",
      });

      await fleetApi.submitVehicleChangeRequest(701, {
        tripCode: "TRP-701",
        currentVehicleNumber: "A",
        requestedVehicleNumber: "C",
        reason: "External fleet needed",
        shiftType: "OTHERS",
      });

      const [urlOwn, initOwn] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(urlOwn).toBe("/api/bff/proxy/trip/vehicle-shift/701");
      expect(initOwn.method).toBe("PUT");
      expect(JSON.parse(String(initOwn.body))).toMatchObject({
        shiftType: "OWN",
        vehicleId: 502,
        requestedVehicleId: 502,
      });

      const [urlOthers, initOthers] = fetchMock.mock.calls[1] as [string, RequestInit];
      expect(urlOthers).toBe("/api/bff/proxy/trip/vehicle-change/701");
      expect(initOthers.method).toBe("PUT");
      expect(JSON.parse(String(initOthers.body))).toMatchObject({
        shiftType: "OTHERS",
        requestedVehicleNumber: "C",
      });
    });

    it("getCheckpoint resolves checkpoint by id from wrapped lists, returns NOT_FOUND when absent, and handles upstream failure", async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              success: true,
              data: {
                allCheckpoints: [
                  { virtualCheckpointId: 1, checkPointName: "Thankot", lat: 27.69, lng: 85.2 },
                  { virtualCheckpointId: 2, checkPointName: "Mugling", lat: 27.85, lng: 84.56 },
                ],
              },
              error: null,
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          )
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              success: true,
              data: [{ checkpointId: 1, name: "Thankot", latitude: 27.69, longitude: 85.2 }],
              error: null,
            }),
            { status: 200, headers: { "content-type": "application/json" } }
          )
        )
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              success: false,
              data: null,
              error: { code: "HTTP_502", message: "Upstream down" },
            }),
            { status: 502, headers: { "content-type": "application/json" } }
          )
        );
      vi.stubGlobal("fetch", fetchMock);

      const found = await fleetApi.getCheckpoint(2);
      expect(found.success).toBe(true);
      expect(found.data?.checkpointId).toBe(2);
      expect(found.data?.name).toBe("Mugling");

      const missing = await fleetApi.getCheckpoint(999);
      expect(missing.success).toBe(false);
      expect(missing.data).toBeNull();
      expect(missing.error?.code).toBe("NOT_FOUND");

      const failed = await fleetApi.getCheckpoint(1);
      expect(failed.success).toBe(false);
      expect(failed.data).toBeNull();
      expect(failed.error?.code).toBe("HTTP_502");
    });

    it("calls /api/bff/reference/:kind and /api/bff/geo/reverse-batch", async () => {
      const fetchMock = vi.fn().mockImplementation(async () =>
        new Response(JSON.stringify({ success: true, data: [], error: null }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      );
      vi.stubGlobal("fetch", fetchMock);

      await fleetApi.getReference("plate-colors");
      await fleetApi.reverseGeocodeBatch([{ lat: 27.7, lng: 85.3 }]);

      expect((fetchMock.mock.calls[0] as [string])[0]).toBe("/api/bff/reference/plate-colors");
      expect((fetchMock.mock.calls[1] as [string])[0]).toBe("/api/bff/geo/reverse-batch");
    });
  });

  describe("tripServer.ts", () => {
    it("returns empty defaults when unauthenticated", async () => {
      expect(await loadTripsWithLabelsServer()).toEqual({ trips: [], total: 0 });
      expect(await loadTripDetailWithLabelsServer(701)).toEqual({ trip: null, routeCoords: [] });
      expect(await loadShipmentTrackingInitialServer()).toEqual({
        trips: [],
        vehicleLocations: [],
      });
    });

    it("loads trips and resolves missing geo labels via reverseGeocodeBatch while preserving explicit labels", async () => {
      const { sid, cookieValue } = createSessionRecord(
        { accessToken: `mock.1.${Date.now() + 300_000}`, refreshToken: "ref-1" },
        makeAdminProfile(1)
      );
      createdSids.push(sid);
      mockCookieMap.set(SESSION_COOKIE_NAME, cookieValue);

      // Clear pre-seeded labels on trip 701 so batch reverseGeocodeBatch resolves them
      globalForMock.__lodbodMockState!.trips[0].pickupLabel = undefined;
      globalForMock.__lodbodMockState!.trips[0].deliveryLabel = undefined;

      const allRes = await loadTripsWithLabelsServer({ limit: 20 });
      expect(allRes.total).toBe(3);
      expect(allRes.trips).toHaveLength(3);
      expect(allRes.trips[0].pickupLabel).toBe("Birgunj Dry Port, Parsa, Madhesh");
      expect(allRes.trips[0].deliveryLabel).toBe("Kalanki, Kathmandu, Bagmati");
      expect(geoCache.get(makeGeoKey(27.0104, 84.8777))).toBe(
        "Birgunj Dry Port, Parsa, Madhesh"
      );

      const completedRes = await loadTripsWithLabelsServer({ completedOnly: true });
      expect(completedRes.trips.every((t) => t.status === "completed")).toBe(true);
      expect(completedRes.trips).toHaveLength(1);

      const ongoingRes = await loadTripsWithLabelsServer({ ongoingOnly: true });
      expect(ongoingRes.trips).toHaveLength(2);
    });

    it("loads trip detail with explicit coords and falls back cleanly when trip/coords fails or trip is missing", async () => {
      const { sid, cookieValue } = createSessionRecord(
        { accessToken: `mock.1.${Date.now() + 300_000}`, refreshToken: "ref-1" },
        makeAdminProfile(1)
      );
      createdSids.push(sid);
      mockCookieMap.set(SESSION_COOKIE_NAME, cookieValue);

      const detail = await loadTripDetailWithLabelsServer(701);
      expect(detail.trip?.tripId).toBe(701);
      expect(detail.routeCoords).toHaveLength(3);

      const missing = await loadTripDetailWithLabelsServer(99999);
      expect(missing).toEqual({ trip: null, routeCoords: [] });

      // Synthesizes pickup -> current -> delivery when trip/coords fails
      const realAdapter = adapterFactory.getRestAdapter();
      vi.spyOn(realAdapter, "request").mockImplementation(async (method, path) => {
        if (path.startsWith("trip/coords/")) {
          return {
            success: false,
            data: null,
            error: { code: "UPSTREAM_ERROR", message: "coords unavailable" },
          };
        }
        return new MockRestAdapter().request(method, path);
      });
      vi.spyOn(adapterFactory, "getRestAdapter").mockReturnValue(realAdapter);

      const fallbackDetail = await loadTripDetailWithLabelsServer(701);
      expect(fallbackDetail.trip?.tripId).toBe(701);
      expect(fallbackDetail.routeCoords).toEqual([
        { lat: 27.0104, lng: 84.8777 },
        { lat: 27.5162, lng: 84.8981 },
        { lat: 27.6939, lng: 85.2818 },
      ]);
    });

    it("loads shipment tracking initial data and tolerates vehicle-locations upstream errors", async () => {
      const { sid, cookieValue } = createSessionRecord(
        { accessToken: `mock.1.${Date.now() + 300_000}`, refreshToken: "ref-1" },
        makeAdminProfile(1)
      );
      createdSids.push(sid);
      mockCookieMap.set(SESSION_COOKIE_NAME, cookieValue);

      const tracking = await loadShipmentTrackingInitialServer();
      expect(tracking.trips).toHaveLength(2);
      expect(tracking.vehicleLocations).toHaveLength(3);
      expect(tracking.vehicleLocations[0].vehicleNumber).toBe("Ma Pra-03-001-Kha-4821");

      const realAdapter = new MockRestAdapter();
      vi.spyOn(realAdapter, "request").mockImplementation(async (method, path, opts) => {
        if (path === "vehicle/vehicle-locations") {
          return {
            success: false,
            data: null,
            error: { code: "HTTP_503", message: "telemetry offline" },
          };
        }
        return new MockRestAdapter().request(method, path, opts);
      });
      vi.spyOn(adapterFactory, "getRestAdapter").mockReturnValue(realAdapter);

      const partial = await loadShipmentTrackingInitialServer();
      expect(partial.trips).toHaveLength(2);
      expect(partial.vehicleLocations).toEqual([]);
    });
  });

  describe("MockRestAdapter fleet, trips, shift requests, checkpoints, approvals & TQMS endpoints", () => {
    it("supports vehicles CRUD, filtering, partial search, uniqueness check, locations, and eligible statuses", async () => {
      const adapter = new MockRestAdapter();

      const listRes = await adapter.request<undefined, VehicleDto[]>("GET", "vehicle", {
        query: { page: 1, limit: 10 },
      });
      expect(listRes.success).toBe(true);
      expect(listRes.data).toHaveLength(4);

      const byId = await adapter.request<undefined, VehicleDto>("GET", "vehicle/get-vehicle/501");
      expect(byId.success).toBe(true);
      expect(byId.data?.vehicleNumber).toBe("Ma Pra-03-001-Kha-4821");

      const uniqueTaken = await adapter.request<Record<string, unknown>, { isUnique: boolean; exists: boolean }>(
        "POST",
        "vehicle/unique-vehicle-number",
        { body: { vehicleNumber: "ma pra-03-001-kha-4821" } }
      );
      expect(uniqueTaken.data).toEqual({ isUnique: false, available: false, exists: true });

      const uniqueExcluded = await adapter.request<Record<string, unknown>, { isUnique: boolean; exists: boolean }>(
        "POST",
        "vehicle/unique-vehicle-number",
        { body: { vehicleNumber: "Ma Pra-03-001-Kha-4821", vehicleId: 501 } }
      );
      expect(uniqueExcluded.data).toEqual({ isUnique: true, available: true, exists: false });

      const created = await adapter.request<Record<string, unknown>, VehicleDto>("POST", "vehicle", {
        body: { vehicleNumber: "Ko Pra-01-002-Kha-1122", plateType: "PROVINCIAL", capacity: 16 },
      });
      expect(created.success).toBe(true);
      const newId = created.data!.vehicleId;

      const updated = await adapter.request("PUT", `vehicle/${newId}`, {
        body: { status: "EN_ROUTE" },
      });
      expect(updated.success).toBe(true);

      const filtered = await adapter.request<Record<string, unknown>, VehicleDto[]>("POST", "vehicle/filter", {
        body: {},
      });
      expect(filtered.data?.length).toBeGreaterThanOrEqual(5);

      const partial = await adapter.request<Record<string, unknown>, VehicleDto[]>(
        "POST",
        "vehicle/partial-search",
        { body: { search: "Ko Pra" } }
      );
      expect(partial.success).toBe(true);

      const deleted = await adapter.request("DELETE", `vehicle/${newId}`);
      expect(deleted.success).toBe(true);

      const locs = await adapter.request<undefined, VehicleLocationPoint[]>("GET", "vehicle/vehicle-locations");
      expect(locs.success).toBe(true);
      expect(locs.data).toHaveLength(3);

      const eligGet = await adapter.request<undefined, Array<{ id: number; allowForNewRequests: boolean }>>(
        "GET",
        "vehicle/eligible-vehicle-status"
      );
      expect(eligGet.data?.length).toBeGreaterThanOrEqual(4);
      const eligPut = await adapter.request("PUT", "vehicle/eligible-vehicle-status/3", {
        body: { allowForNewRequests: true },
      });
      expect(eligPut.success).toBe(true);
    });

    it("supports vehicle categories and vehicle types CRUD (including order/vehicle-types)", async () => {
      const adapter = new MockRestAdapter();

      const catCreate = await adapter.request<Record<string, unknown>, VehicleCategory>(
        "POST",
        "vehicle/vehicle-categories",
        { body: { name: "Refrigerated Van", description: "Cold chain" } }
      );
      expect(catCreate.success).toBe(true);
      const catId = catCreate.data!.vehicleCategoryId;

      const catGet = await adapter.request<undefined, VehicleCategory>(
        "GET",
        `vehicle/vehicle-category/${catId}`
      );
      expect(catGet.data?.name).toBe("Refrigerated Van");

      await adapter.request("PUT", `vehicle/vehicle-category/${catId}`, {
        body: { name: "Cold Chain Truck" },
      });
      await adapter.request("DELETE", `vehicle/vehicle-category/${catId}`);
      const catAfterDel = await adapter.request("GET", `vehicle/vehicle-category/${catId}`);
      expect(catAfterDel.success).toBe(false);
      expect(catAfterDel.error?.code).toBe("NOT_FOUND");

      const vtList = await adapter.request<undefined, VehicleType[]>("GET", "order/vehicle-types");
      expect(vtList.success).toBe(true);
      expect(vtList.data?.length).toBeGreaterThanOrEqual(4);

      const vtCreate = await adapter.request<Record<string, unknown>, VehicleType>(
        "POST",
        "vehicle/vehicle-types",
        { body: { name: "Mini Dumper", vehicleCategoryId: 2, capacity: 6 } }
      );
      const vtId = vtCreate.data!.vehicleTypeId;
      await adapter.request("PUT", `vehicle/vehicle-types/${vtId}`, { body: { capacity: 8 } });
      const vtGet = await adapter.request<undefined, VehicleType>("GET", `vehicle/vehicle-types/${vtId}`);
      expect(vtGet.data?.capacity).toBe(8);
      await adapter.request("DELETE", `vehicle/vehicle-type/${vtId}`);
      const vtMissing = await adapter.request("GET", `vehicle/vehicle-types/${vtId}`);
      expect(vtMissing.error?.code).toBe("NOT_FOUND");
    });

    it("supports trips, completed trips, schedules, coords, status transitions, shift requests, and virtual checkpoints", async () => {
      const adapter = new MockRestAdapter();

      const ongoingTrips = await adapter.request<undefined, TripDto[]>("GET", "trip/v2", {
        query: { onGoingTrip: true },
      });
      expect(ongoingTrips.data).toHaveLength(2);

      const completedTrips = await adapter.request<undefined, TripDto[]>("GET", "trip/completed-trip");
      expect(completedTrips.data).toHaveLength(1);
      expect(completedTrips.data?.[0]?.status).toBe("completed");

      const coords = await adapter.request("GET", "trip/coords/701");
      expect(coords.success).toBe(true);
      expect(Array.isArray(coords.data)).toBe(true);

      const createdTrip = await adapter.request<Record<string, unknown>, TripDto>("POST", "trip", {
        body: { vehicleId: 501, driverId: 301, pickupLocation: "Itahari", deliveryLocation: "Dharan" },
      });
      expect(createdTrip.data?.status).toBe("created");
      const newTripId = createdTrip.data!.tripId;

      await adapter.request("POST", `trip/status/${newTripId}`, { body: { status: "en_route" } });
      const updatedTrip = await adapter.request<undefined, TripDto>("GET", `trip/${newTripId}`);
      expect(updatedTrip.data?.status).toBe("en_route");

      // Shift requests
      const shiftList = await adapter.request<undefined, VehicleShiftRequestDto[]>(
        "GET",
        "trip/vehicle-change-request"
      );
      expect(shiftList.data).toHaveLength(1);

      const shiftCreate = await adapter.request<Record<string, unknown>, VehicleShiftRequestDto>(
        "PUT",
        `trip/vehicle-change/${newTripId}`,
        {
          body: {
            tripId: newTripId,
            currentVehicleNumber: "Ma Pra-03-001-Kha-4821",
            requestedVehicleNumber: "NA-06-KHA-3319",
            reason: "Route permit renewal",
          },
        }
      );
      expect(shiftCreate.data?.status).toBe("PENDING");
      const shiftId = shiftCreate.data!.shiftRequestId;

      await adapter.request("PUT", `trip/vehicle-change-request/${shiftId}`, {
        body: { status: "APPROVED" },
      });
      const shiftAfter = await adapter.request<undefined, VehicleShiftRequestDto>(
        "GET",
        `trip/vehicle-change-request/${shiftId}`
      );
      expect(shiftAfter.data?.status).toBe("APPROVED");

      // Virtual checkpoints CRUD
      const cpCreate = await adapter.request<Record<string, unknown>, VirtualCheckpointDto>(
        "POST",
        "vehicle/virtual-checkpoint",
        { body: { name: "Pathlaiya Checkpost", latitude: 27.18, longitude: 84.99, radiusMeters: 400 } }
      );
      const cpId = cpCreate.data!.checkpointId;
      await adapter.request("PUT", `vehicle/virtual-checkpoint/${cpId}`, {
        body: { radiusMeters: 600 },
      });
      const cpGet = await adapter.request<undefined, VirtualCheckpointDto>(
        "GET",
        `vehicle/virtual-checkpoint/${cpId}`
      );
      expect(cpGet.data?.radiusMeters).toBe(600);
      await adapter.request("DELETE", `vehicle/virtual-checkpoint/${cpId}`);
      const cpMissing = await adapter.request("GET", `vehicle/virtual-checkpoint/${cpId}`);
      expect(cpMissing.error?.code).toBe("NOT_FOUND");
    });

    it("supports vehicle approval queues (pending/awaiting/edit-requested/declined/rejected/lodbod-pending) and TQMS endpoints", async () => {
      const adapter = new MockRestAdapter();

      // Seed additional statuses matching approval queue modes
      globalForMock.__lodbodMockState!.vehicles.push(
        {
          ...globalForMock.__lodbodMockState!.vehicles[2],
          vehicleId: 505,
          vehicleNumber: "Ba Pra-02-001-Kha-5555",
          approvalStatus: "EDIT_REQUESTED",
        },
        {
          ...globalForMock.__lodbodMockState!.vehicles[2],
          vehicleId: 506,
          vehicleNumber: "Ba Pra-02-001-Kha-6666",
          approvalStatus: "DECLINED",
        },
        {
          ...globalForMock.__lodbodMockState!.vehicles[2],
          vehicleId: 507,
          vehicleNumber: "Ba Pra-02-001-Kha-7777",
          approvalStatus: "AWAITING_ADMIN",
        }
      );

      const tqmsList = await adapter.request<undefined, VehicleDto[]>("GET", "vehicle/tqms");
      expect(tqmsList.data?.some((v) => v.vehicleId === 503)).toBe(true);
      expect(tqmsList.data?.some((v) => v.vehicleId === 504)).toBe(true);
      expect(tqmsList.data?.every((v) => v.approvalStatus !== "APPROVED")).toBe(true);

      const editRequested = await adapter.request<undefined, VehicleDto[]>("GET", "vehicle", {
        query: { status: "EDIT_REQUESTED" },
      });
      expect(editRequested.data?.map((v) => v.vehicleId)).toEqual([505]);

      const awaitingAdmin = await adapter.request<undefined, VehicleDto[]>("GET", "vehicle", {
        query: { status: "AWAITING_ADMIN" },
      });
      expect(awaitingAdmin.data?.map((v) => v.vehicleId)).toEqual([507]);

      const declinedBeforeReject = await adapter.request<undefined, VehicleDto[]>(
        "GET",
        "vehicle/rejected-data"
      );
      expect(declinedBeforeReject.data?.map((v) => v.vehicleId)).toEqual([506]);

      const tqmsDetail = await adapter.request<undefined, VehicleDto>(
        "GET",
        "vehicle/tqms-vehicle/504"
      );
      expect(tqmsDetail.data?.vehicleId).toBe(504);

      const pendingDetail = await adapter.request<undefined, VehicleDto>(
        "GET",
        "vehicle/tqms/vehicle/503"
      );
      expect(pendingDetail.data?.vehicleId).toBe(503);

      // Approve 503 via vehicle/vehicle-approval
      await adapter.request("POST", "vehicle/vehicle-approval", {
        body: { vehicleId: 503, action: "APPROVE" },
      });
      const v503 = await adapter.request<undefined, VehicleDto>("GET", "vehicle/get-vehicle/503");
      expect(v503.data?.approvalStatus).toBe("APPROVED");

      // Reject 504 via vehicle/vehicle-action/504
      await adapter.request("POST", "vehicle/vehicle-action/504", {
        body: { vehicleId: 504, action: "REJECT", status: "REJECTED" },
      });
      const rejectedAfter = await adapter.request<undefined, VehicleDto[]>(
        "GET",
        "vehicle/rejected-data"
      );
      expect(rejectedAfter.data?.map((v) => v.vehicleId)).toEqual(
        expect.arrayContaining([504, 506])
      );

      // TQMS users list & approve
      const tqmsUsers = await adapter.request<undefined, Array<{ vehicleOwnerId: number }>>(
        "GET",
        "users/tqms-user"
      );
      expect(tqmsUsers.data?.length).toBeGreaterThanOrEqual(2);

      const approveOwner = await adapter.request("POST", "users/tqms-user", {
        body: { vehicleOwnerId: 202, tqmsVerified: true, status: "approved" },
      });
      expect(approveOwner.success).toBe(true);
      const updatedOwner = globalForMock.__lodbodMockState!.vehicleOwners.find(
        (o) => o.vehicleOwnerId === 202
      );
      expect(updatedOwner?.tqmsVerified).toBe(true);
      expect(updatedOwner?.status).toBe("ACTIVE");
    });
  });
});
