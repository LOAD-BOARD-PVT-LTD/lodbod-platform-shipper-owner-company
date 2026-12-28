import {
  errEnvelope,
  okEnvelope,
  type ApiEnvelope,
  type BackendRestAdapter,
  type HttpMethod,
  type RequestContext,
} from "@/core/contracts/api";
import type {
  AuthSessionPayload,
  FederateResponse,
  LoginRequest,
  VerifyOtpRequest,
} from "@/core/contracts/auth";
import type { DashboardSummaryDto } from "@/core/contracts/domain";
import { createInitialMockState, type MockState, type MockUserRecord } from "./mockDataset";

const globalForMock = globalThis as unknown as {
  __lodbodMockState?: MockState;
};

function getMockState(): MockState {
  if (!globalForMock.__lodbodMockState) {
    globalForMock.__lodbodMockState = createInitialMockState();
  }
  return globalForMock.__lodbodMockState;
}

function makeMockTokens(userId: number) {
  const expMs = Date.now() + 1000 * 60 * 60; // 1 hour
  return {
    accessToken: `mock.${userId}.${expMs}`,
    refreshToken: `mock_refresh.${userId}.${Date.now() + 1000 * 60 * 60 * 24 * 7}`,
    idToken: `mock_id.${userId}.${expMs}`,
    expiresInSeconds: 3600,
  };
}

function resolveUserFromCtx(state: MockState, ctx?: RequestContext): MockUserRecord {
  const token = ctx?.accessToken;
  if (token?.startsWith("mock.")) {
    const userId = Number(token.split(".")[1]);
    const found = state.users.find((u) => u.profile.user.userId === userId);
    if (found) return found;
  }
  return state.users[0];
}

function paginate<T>(items: T[], query?: Record<string, string | number | boolean | undefined>) {
  const rawPage = Number(query?.page);
  const rawLimit = Number(query?.limit);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 1;
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(100, Math.floor(rawLimit)) : 10;
  const total = items.length;
  const start = (page - 1) * limit;
  const sliced = items.slice(start, start + limit);
  return {
    data: sliced,
    meta: {
      page,
      limit,
      total,
      hasNextPage: start + limit < total,
    },
  };
}

function normalizePath(raw: string): string {
  return raw.replace(/^\/+/, "").replace(/\/+$/, "");
}

function extractId(path: string): number | null {
  const parts = path.split("/");
  const last = Number(parts[parts.length - 1]);
  return Number.isFinite(last) && last > 0 ? last : null;
}

function buildDashboardForUser(state: MockState, user: MockUserRecord): DashboardSummaryDto {
  const roleCode = user.profile.user.roles[0]?.roleCode ?? "PLATFORM_ADMIN";
  const ongoingTrips = state.trips.filter((t) =>
    ["journey_started", "en_route", "on_hold", "resume_journey"].includes(t.status)
  );

  if (roleCode === "SHIPPER" || roleCode.startsWith("STAFF_")) {
    return {
      roleCode,
      kpis: [
        { key: "total_orders", label: "Total Orders", value: state.orders.length, delta: "+12%", tone: "primary" },
        { key: "active_bids", label: "Active Bid Requests", value: state.bidRequests.filter((b) => b.status === "NEW").length, tone: "info" },
        { key: "ongoing_trips", label: "Ongoing Shipments", value: ongoingTrips.length, tone: "success" },
        { key: "completed_orders", label: "Completed Deliveries", value: state.orders.filter((o) => o.status === "COMPLETED").length, tone: "warning" },
      ],
      chartSeries: {
        labels: ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
        orders: [8, 12, 11, 15, 19, 24],
        trips: [7, 10, 11, 14, 17, 21],
        revenue: [320000, 480000, 410000, 590000, 720000, 860000],
      },
      vehicleStatusBreakdown: [
        { label: "En Route", count: 1 },
        { label: "Journey Started", count: 1 },
        { label: "Completed", count: 1 },
      ],
      vehicleLocations: state.vehicleLocations,
      ongoingTrips,
      recentOrders: state.orders,
      announcements: state.contents.filter((c) => c.status === "PUBLISHED"),
    };
  }

  if (roleCode === "VEHICLE_OWNER") {
    return {
      roleCode,
      kpis: [
        { key: "total_vehicles", label: "Registered Vehicles", value: state.vehicles.filter((v) => v.vehicleOwnerId === 201).length, tone: "primary" },
        { key: "active_trips", label: "Ongoing Trips", value: ongoingTrips.length, tone: "success" },
        { key: "open_bids", label: "Available Load Requests", value: state.bidRequests.filter((b) => b.status === "NEW").length, tone: "info" },
        { key: "points_balance", label: "LODBOD Points", value: user.profile.user.points ?? 1250, tone: "warning" },
      ],
      chartSeries: {
        labels: ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
        orders: [5, 7, 9, 8, 12, 14],
        trips: [5, 7, 8, 8, 11, 13],
        revenue: [185000, 245000, 310000, 290000, 410000, 480000],
      },
      vehicleStatusBreakdown: [
        { label: "En Route", count: 1 },
        { label: "Journey Started", count: 1 },
        { label: "Parked", count: 1 },
      ],
      vehicleLocations: state.vehicleLocations,
      ongoingTrips,
      recentOrders: state.orders,
      announcements: state.contents.filter((c) => c.status === "PUBLISHED"),
    };
  }

  return {
    roleCode,
    kpis: [
      { key: "total_shippers", label: "Active Shippers", value: state.shippers.length, delta: "+4 this month", tone: "primary" },
      { key: "total_owners", label: "Vehicle Owners", value: state.vehicleOwners.length, delta: "1 pending", tone: "info" },
      { key: "total_vehicles", label: "Fleet Vehicles", value: state.vehicles.length, delta: "2 pending KYC", tone: "warning" },
      { key: "ongoing_trips", label: "Live Ongoing Trips", value: ongoingTrips.length, delta: "100% GPS active", tone: "success" },
    ],
    chartSeries: {
      labels: ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
      orders: [22, 29, 34, 41, 48, 56],
      trips: [19, 25, 31, 38, 44, 51],
      revenue: [1200000, 1450000, 1780000, 2100000, 2450000, 2900000],
    },
    vehicleStatusBreakdown: [
      { label: "En Route", count: 1 },
      { label: "Journey Started", count: 1 },
      { label: "Parked", count: 1 },
      { label: "Off Duty", count: 1 },
    ],
    vehicleLocations: state.vehicleLocations,
    ongoingTrips,
    recentOrders: state.orders,
    announcements: state.contents.filter((c) => c.status === "PUBLISHED"),
  };
}

export class MockRestAdapter implements BackendRestAdapter {
  readonly driver = "mock" as const;

  async request<TReq = unknown, TRes = unknown>(
    method: HttpMethod,
    rawPath: string,
    options?: {
      query?: Record<string, string | number | boolean | undefined>;
      body?: TReq;
      ctx?: RequestContext;
      headers?: Record<string, string>;
    }
  ): Promise<ApiEnvelope<TRes>> {
    const state = getMockState();
    const path = normalizePath(rawPath);
    const query = options?.query ?? {};
    const body = (options?.body ?? {}) as Record<string, unknown>;
    const currentUser = resolveUserFromCtx(state, options?.ctx);

    // AUTH ENDPOINTS
    if (method === "POST" && path === "auth/federate") {
      const username = String(body.username ?? "").trim().toLowerCase();
      const found = state.users.find(
        (u) => u.email.toLowerCase() === username || u.contactNumber === username
      );
      if (!found) {
        return errEnvelope("USER_NOT_FOUND", "No account found with this email or mobile number.");
      }
      const res: FederateResponse = {
        username: found.email,
        loginMethod: found.loginMethod,
        emailVerified: Boolean(found.profile.user.emailVerified),
        isVerified: Boolean(found.profile.user.isVerified),
        cancelledOrders: found.profile.user.cancelledOrders ?? 0,
        blockedUntil: found.profile.user.blockedUntil ?? null,
        maskedContact: found.contactNumber.replace(/^(\d{2})\d+(\d{2})$/, "$1******$2"),
      };
      return okEnvelope(res as unknown as TRes);
    }

    if (method === "POST" && path === "auth/login") {
      const payload = body as unknown as LoginRequest;
      const username = String(payload.username ?? "").trim().toLowerCase();
      const found = state.users.find(
        (u) => u.email.toLowerCase() === username || u.contactNumber === username
      );
      if (!found || found.password !== payload.password) {
        return errEnvelope("INVALID_CREDENTIALS", "Invalid username or password.");
      }
      const sessionPayload: AuthSessionPayload = {
        tokens: makeMockTokens(found.profile.user.userId),
        profile: found.profile,
      };
      return okEnvelope(sessionPayload as unknown as TRes);
    }

    if (method === "POST" && (path === "auth/verify-code" || path === "auth/verify-otp")) {
      const payload = body as unknown as Partial<VerifyOtpRequest> & {
        contactNumber?: string;
        verificationCode?: string;
      };
      const code = String(payload.verificationCode ?? payload.otp ?? "").trim();
      if (!code || code.length < 4) {
        return errEnvelope("INVALID_OTP", "Please enter a valid OTP code.");
      }
      const username = String(payload.username ?? payload.contactNumber ?? "").trim().toLowerCase();
      const found =
        state.users.find(
          (u) => u.email.toLowerCase() === username || u.contactNumber === username
        ) ?? state.users[1];
      const sessionPayload: AuthSessionPayload = {
        tokens: makeMockTokens(found.profile.user.userId),
        profile: found.profile,
      };
      return okEnvelope(sessionPayload as unknown as TRes);
    }

    if (method === "GET" && path === "auth/refresh") {
      const authHeader = String(
        options?.headers?.Authorization ?? options?.headers?.authorization ?? ""
      );
      const refreshMatch = authHeader.match(/mock_refresh\.(\d+)\./);
      const refreshedUser = refreshMatch
        ? state.users.find((u) => u.profile.user.userId === Number(refreshMatch[1])) ?? currentUser
        : currentUser;
      return okEnvelope(makeMockTokens(refreshedUser.profile.user.userId) as unknown as TRes);
    }

    if (method === "POST" && (path === "auth/shipper-signup" || path === "auth/vehicle-owner-signup")) {
      const isShipper = path === "auth/shipper-signup";
      const newId = state.users.length + 100;
      const email = String(body.email ?? `user${newId}@lodbod.test`);
      const contactNumber = String(body.contactNumber ?? `9801000${newId}`);
      const newRecord: MockUserRecord = {
        email,
        contactNumber,
        password: String(body.password ?? "Password123!"),
        loginMethod: "PASSWORD",
        profile: {
          tripAccess: true,
          user: {
            userId: newId,
            firstName: String(body.firstName ?? "New"),
            lastName: String(body.lastName ?? "User"),
            email,
            contactNumber,
            isApproved: false,
            isVerified: true,
            emailVerified: true,
            roles: [
              {
                roleId: isShipper ? 2 : 3,
                roleName: isShipper ? "Shipper" : "Vehicle Owner",
                roleCode: isShipper ? "SHIPPER" : "VEHICLE_OWNER",
                systemDefault: 1,
              },
            ],
            permissions: isShipper ? state.roles[1].permissions : state.roles[2].permissions,
          },
        },
      };
      state.users.push(newRecord);
      return okEnvelope({ registered: true, username: email } as unknown as TRes);
    }

    if (
      method === "POST" &&
      (path === "auth/send-code" ||
        path === "auth/createotp" ||
        path === "auth/verify-email" ||
        path === "auth/verify-reset-password" ||
        path === "auth/reset-password" ||
        path === "auth/password" ||
        path === "auth/user-password" ||
        path === "auth/agree-terms" ||
        path === "auth/user-tc-agree")
    ) {
      return okEnvelope({ verified: true, message: "Operation completed." } as unknown as TRes);
    }

    if (path === "auth/profile" || path === "users/profile") {
      if (method === "GET") {
        return okEnvelope(currentUser.profile as unknown as TRes);
      }
      if (method === "PUT") {
        currentUser.profile = {
          ...currentUser.profile,
          user: {
            ...currentUser.profile.user,
            firstName: String(body.firstName ?? currentUser.profile.user.firstName),
            lastName: String(body.lastName ?? currentUser.profile.user.lastName),
            address: String(body.address ?? currentUser.profile.user.address ?? ""),
          },
        };
        return okEnvelope(currentUser.profile as unknown as TRes);
      }
    }

    if (
      (method === "POST" || method === "PUT") &&
      path === "auth/password"
    ) {
      return okEnvelope({ verified: true, message: "Password updated." } as unknown as TRes);
    }

    if ((method === "PUT" && path === "users/log-out") || (method === "POST" && path === "auth/logout")) {
      return okEnvelope({ loggedOut: true } as unknown as TRes);
    }

    // REFERENCE DATA
    if (method === "GET" && path === "public/administrative-divisions") {
      return okEnvelope(state.divisions as unknown as TRes);
    }
    if (method === "GET" && (path === "vehicle/units" || path === "vehicle/unit")) {
      return okEnvelope(state.units as unknown as TRes);
    }
    if (method === "GET" && path === "vehicle/plate-colors") {
      return okEnvelope(state.plateColors as unknown as TRes);
    }
    if (method === "GET" && path === "vehicle/policy-types") {
      return okEnvelope(state.policyTypes as unknown as TRes);
    }
    if (method === "GET" && path === "vehicle/insurance-company") {
      return okEnvelope(state.insuranceCompanies as unknown as TRes);
    }
    if (method === "GET" && path === "vehicle/sthaniya") {
      return okEnvelope(state.sthaniya as unknown as TRes);
    }

    // DASHBOARD
    if (method === "GET" && path.startsWith("dashboard/")) {
      return okEnvelope(buildDashboardForUser(state, currentUser) as unknown as TRes);
    }

    // NOTIFICATIONS
    if (path === "notification/v2" && method === "GET") {
      const paged = paginate(state.notifications, query);
      const unreadCount = state.notifications.filter((n) => !n.isRead).length;
      return okEnvelope(
        {
          items: paged.data,
          unreadCount,
        } as unknown as TRes,
        paged.meta
      );
    }
    if (method === "PUT" && path === "notification/seen/all") {
      state.notifications = state.notifications.map((n) => ({ ...n, isRead: true }));
      return okEnvelope({ unreadCount: 0 } as unknown as TRes);
    }
    if (method === "PUT" && path.startsWith("notification/seen/")) {
      const id = extractId(path);
      state.notifications = state.notifications.map((n) =>
        n.notificationId === id ? { ...n, isRead: true } : n
      );
      return okEnvelope({ updated: true } as unknown as TRes);
    }
    if (method === "POST" && (path === "notification/send" || path === "notification/message")) {
      const created = {
        notificationId: state.notifications.length + 1,
        title: String(body.title ?? "LODBOD Update"),
        body: String(body.body ?? body.message ?? "Notification dispatched."),
        type: "other" as const,
        isRead: false,
        createdAt: new Date().toISOString(),
      };
      state.notifications.unshift(created);
      return okEnvelope(created as unknown as TRes);
    }

    // VEHICLE CATEGORIES & TYPES
    if (path.startsWith("vehicle/vehicle-categor")) {
      const id = extractId(path);
      if (method === "GET") {
        if (id) {
          const found = state.vehicleCategories.find((c) => c.vehicleCategoryId === id);
          return found
            ? okEnvelope(found as unknown as TRes)
            : errEnvelope("NOT_FOUND", "Vehicle category not found.");
        }
        const paged = paginate(state.vehicleCategories, query);
        return okEnvelope(paged.data as unknown as TRes, paged.meta);
      }
      if (method === "POST") {
        if (body.contractId) {
          const cid = Number(body.contractId);
          state.contracts = state.contracts.map((c) =>
            c.contractId === cid ? { ...c, ...body, contractId: cid } : c
          );
          return okEnvelope({ updated: true, contractId: cid } as unknown as TRes);
        }
        const next = {
          vehicleCategoryId: Date.now() % 100000,
          name: String(body.name ?? "New Category"),
          description: String(body.description ?? ""),
          status: "ACTIVE" as const,
          createdAt: new Date().toISOString(),
        };
        state.vehicleCategories.unshift(next);
        return okEnvelope(next as unknown as TRes);
      }
      if (method === "PUT" && id) {
        state.vehicleCategories = state.vehicleCategories.map((c) =>
          c.vehicleCategoryId === id ? { ...c, ...body } : c
        );
        return okEnvelope({ updated: true } as unknown as TRes);
      }
      if (method === "DELETE" && id) {
        state.vehicleCategories = state.vehicleCategories.filter((c) => c.vehicleCategoryId !== id);
        return okEnvelope({ deleted: true } as unknown as TRes);
      }
    }

    if (path.startsWith("vehicle/vehicle-type") || path === "order/vehicle-types") {
      const id = extractId(path);
      if (method === "GET") {
        if (id) {
          const found = state.vehicleTypes.find((vt) => vt.vehicleTypeId === id);
          return found
            ? okEnvelope(found as unknown as TRes)
            : errEnvelope("NOT_FOUND", "Vehicle type not found.");
        }
        const paged = paginate(state.vehicleTypes, query);
        return okEnvelope(paged.data as unknown as TRes, paged.meta);
      }
      if (method === "POST") {
        if (body.contractId) {
          const cid = Number(body.contractId);
          state.contracts = state.contracts.map((c) =>
            c.contractId === cid ? { ...c, ...body, contractId: cid } : c
          );
          return okEnvelope({ updated: true, contractId: cid } as unknown as TRes);
        }
        const next = {
          vehicleTypeId: Date.now() % 100000,
          name: String(body.name ?? "New Vehicle Type"),
          vehicleCategoryId: Number(body.vehicleCategoryId ?? 1),
          capacity: Number(body.capacity ?? 10),
          unitName: String(body.unitName ?? "Ton"),
          status: "ACTIVE" as const,
        };
        state.vehicleTypes.unshift(next);
        return okEnvelope(next as unknown as TRes);
      }
      if (method === "PUT" && id) {
        state.vehicleTypes = state.vehicleTypes.map((vt) =>
          vt.vehicleTypeId === id ? { ...vt, ...body } : vt
        );
        return okEnvelope({ updated: true } as unknown as TRes);
      }
      if (method === "DELETE" && id) {
        state.vehicleTypes = state.vehicleTypes.filter((vt) => vt.vehicleTypeId !== id);
        return okEnvelope({ deleted: true } as unknown as TRes);
      }
    }

    // VEHICLES & LIVE LOCATIONS & TQMS
    if (path === "vehicle/vehicle-locations") {
      return okEnvelope(state.vehicleLocations as unknown as TRes);
    }

    if (path === "vehicle/tqms" || path === "vehicle/rejected-data") {
      const list =
        path === "vehicle/rejected-data"
          ? state.vehicles.filter((v) => v.approvalStatus === "REJECTED" || v.approvalStatus === "DECLINED")
          : state.vehicles.filter((v) => v.approvalStatus !== "APPROVED");
      const paged = paginate(list, query);
      return okEnvelope(paged.data as unknown as TRes, paged.meta);
    }

    if (path.startsWith("vehicle/tqms-vehicle/") || path.startsWith("vehicle/tqms/vehicle/") || path.startsWith("vehicle/get-vehicle/")) {
      const id = extractId(path);
      const found = state.vehicles.find((v) => v.vehicleId === id) ?? state.vehicles[0];
      return okEnvelope(found as unknown as TRes);
    }

    if (method === "POST" && (path === "vehicle/vehicle-approval" || path.startsWith("vehicle/vehicle-action/"))) {
      const id = Number(body.vehicleId ?? extractId(path) ?? 503);
      state.vehicles = state.vehicles.map((v) =>
        v.vehicleId === id
          ? {
              ...v,
              approvalStatus:
                body.action === "REJECT" || body.status === "REJECTED"
                  ? "REJECTED"
                  : "APPROVED",
            }
          : v
      );
      return okEnvelope({ updated: true } as unknown as TRes);
    }

    if (path === "vehicle/virtual-checkpoint" || path.startsWith("vehicle/virtual-checkpoint/")) {
      const id = extractId(path);
      if (method === "GET") {
        if (id) {
          const found = state.checkpoints.find((c) => c.checkpointId === id);
          return found
            ? okEnvelope(found as unknown as TRes)
            : errEnvelope("NOT_FOUND", "Checkpoint not found.");
        }
        const paged = paginate(state.checkpoints, query);
        return okEnvelope(paged.data as unknown as TRes, paged.meta);
      }
      if (method === "POST") {
        if (body.contractId) {
          const cid = Number(body.contractId);
          state.contracts = state.contracts.map((c) =>
            c.contractId === cid ? { ...c, ...body, contractId: cid } : c
          );
          return okEnvelope({ updated: true, contractId: cid } as unknown as TRes);
        }
        const next = {
          checkpointId: Date.now() % 100000,
          name: String(body.name ?? "New Checkpoint"),
          latitude: Number(body.latitude ?? 27.7),
          longitude: Number(body.longitude ?? 85.3),
          radiusMeters: Number(body.radiusMeters ?? 300),
          status: "ACTIVE" as const,
          createdAt: new Date().toISOString(),
        };
        state.checkpoints.unshift(next);
        return okEnvelope(next as unknown as TRes);
      }
      if (method === "PUT" && id) {
        state.checkpoints = state.checkpoints.map((c) =>
          c.checkpointId === id ? { ...c, ...body } : c
        );
        return okEnvelope({ updated: true } as unknown as TRes);
      }
      if (method === "DELETE" && id) {
        state.checkpoints = state.checkpoints.filter((c) => c.checkpointId !== id);
        return okEnvelope({ deleted: true } as unknown as TRes);
      }
    }

    if (path === "vehicle" || path.startsWith("vehicle/")) {
      const id = extractId(path);
      if (method === "GET") {
        if (id && !path.includes("subscription")) {
          const found = state.vehicles.find((v) => v.vehicleId === id);
          return found
            ? okEnvelope(found as unknown as TRes)
            : errEnvelope("NOT_FOUND", "Vehicle not found.");
        }
        const statusFilter = query.status ? String(query.status).toUpperCase() : null;
        const filtered = statusFilter
          ? state.vehicles.filter((v) => v.approvalStatus === statusFilter || v.status === statusFilter)
          : state.vehicles;
        const paged = paginate(filtered, query);
        return okEnvelope(paged.data as unknown as TRes, paged.meta);
      }
      if (method === "POST" && (path === "vehicle" || path === "vehicle/filter" || path === "vehicle/partial-search")) {
        if (path === "vehicle") {
          const next = {
            vehicleId: Date.now() % 100000,
            vehicleNumber: String(body.vehicleNumber ?? "Ba Pra-01-009-Kha-1234"),
            plateType: (body.plateType as "ZONAL" | "PROVINCIAL" | "EMBOSSED") ?? "PROVINCIAL",
            vehicleTypeId: Number(body.vehicleTypeId ?? 1),
            vehicleTypeName: "10-Wheeler Open Truck (18 Ton)",
            vehicleOwnerId: 201,
            vehicleOwnerName: "Narayani Freight Carriers",
            capacity: Number(body.capacity ?? 18),
            unitName: "Ton",
            status: "PARK",
            approvalStatus: "PENDING" as const,
            createdAt: new Date().toISOString(),
          };
          state.vehicles.unshift(next);
          return okEnvelope(next as unknown as TRes);
        }
        const paged = paginate(state.vehicles, query);
        return okEnvelope(paged.data as unknown as TRes, paged.meta);
      }
      if (method === "PUT" && id) {
        state.vehicles = state.vehicles.map((v) =>
          v.vehicleId === id ? { ...v, ...body } : v
        );
        return okEnvelope({ updated: true } as unknown as TRes);
      }
      if (method === "DELETE" && id) {
        state.vehicles = state.vehicles.filter((v) => v.vehicleId !== id);
        return okEnvelope({ deleted: true } as unknown as TRes);
      }
    }

    // TRIPS & SHIFT REQUESTS
    if (
      path.startsWith("trip/vehicle-change-request") ||
      path.startsWith("trip/vehicle-shift") ||
      path.startsWith("trip/vehicle-change/")
    ) {
      if (method === "GET") {
        const paged = paginate(state.shiftRequests, query);
        return okEnvelope(paged.data as unknown as TRes, paged.meta);
      }
      if (method === "POST" || (method === "PUT" && path.startsWith("trip/vehicle-change/"))) {
        const tripId = Number(body.tripId ?? extractId(path) ?? 701);
        const trip = state.trips.find((t) => t.tripId === tripId);
        const next = {
          shiftRequestId: Date.now() % 100000,
          tripId,
          tripCode: String(body.tripCode ?? trip?.tripCode ?? `TRP-${tripId}`),
          currentVehicleNumber: String(
            body.currentVehicleNumber ?? trip?.vehicleNumber ?? "Ma Pra-03-001-Kha-4821"
          ),
          requestedVehicleNumber: String(
            body.requestedVehicleNumber ?? body.vehicleNumber ?? "Ba Pra-01-004-Kha-9104"
          ),
          reason: String(body.reason ?? "Operational vehicle reassignment"),
          status: "PENDING" as const,
          requestedBy:
            `${currentUser.profile.user.firstName} ${currentUser.profile.user.lastName}`.trim() ||
            currentUser.email,
          createdAt: new Date().toISOString(),
        };
        state.shiftRequests.unshift(next);
        return okEnvelope(next as unknown as TRes);
      }
      if (method === "PUT") {
        const id = extractId(path);
        state.shiftRequests = state.shiftRequests.map((sr) =>
          sr.shiftRequestId === id
            ? { ...sr, status: (body.status as "APPROVED" | "REJECTED") ?? "APPROVED" }
            : sr
        );
        return okEnvelope({ updated: true } as unknown as TRes);
      }
    }

    if (path === "trip" || path.startsWith("trip/")) {
      const id = extractId(path);
      if (method === "GET") {
        if (path === "trip/completed-trip") {
          const list = state.trips.filter((t) => t.status === "completed");
          const paged = paginate(list, query);
          return okEnvelope(paged.data as unknown as TRes, paged.meta);
        }
        if (path.startsWith("trip/coords/") || path.startsWith("trip/trip-route/")) {
          const trip = state.trips.find((t) => t.tripId === id) ?? state.trips[0];
          return okEnvelope(
            [
              { lat: trip.pickupLat, lng: trip.pickupLng },
              { lat: trip.currentLat ?? trip.pickupLat, lng: trip.currentLng ?? trip.pickupLng },
              { lat: trip.deliveryLat, lng: trip.deliveryLng },
            ] as unknown as TRes
          );
        }
        if (id && !path.startsWith("trip/v2")) {
          const found = state.trips.find((t) => t.tripId === id);
          return found
            ? okEnvelope(found as unknown as TRes)
            : errEnvelope("NOT_FOUND", "Trip not found.");
        }
        const ongoing = query.onGoingTrip === true || query.onGoingTrip === "true";
        const list = ongoing
          ? state.trips.filter((t) =>
              ["journey_started", "en_route", "on_hold", "resume_journey"].includes(t.status)
            )
          : state.trips;
        const paged = paginate(list, query);
        return okEnvelope(paged.data as unknown as TRes, paged.meta);
      }
      if (method === "POST") {
        if (path.startsWith("trip/status/") && id) {
          state.trips = state.trips.map((t) =>
            t.tripId === id ? { ...t, status: (body.status as typeof t.status) ?? "en_route" } : t
          );
          return okEnvelope({ updated: true } as unknown as TRes);
        }
        const next = {
          tripId: Date.now() % 100000,
          tripCode: `TRP-2026-${Math.floor(1000 + Math.random() * 9000)}`,
          vehicleId: Number(body.vehicleId ?? 501),
          vehicleNumber: String(body.vehicleNumber ?? "Ma Pra-03-001-Kha-4821"),
          driverId: Number(body.driverId ?? 301),
          driverName: String(body.driverName ?? "Ramesh Gurung"),
          pickupLocation: String(body.pickupLocation ?? "Birgunj Dry Port"),
          pickupLat: Number(body.pickupLat ?? 27.0104),
          pickupLng: Number(body.pickupLng ?? 84.8777),
          deliveryLocation: String(body.deliveryLocation ?? "Kalanki, Kathmandu"),
          deliveryLat: Number(body.deliveryLat ?? 27.6939),
          deliveryLng: Number(body.deliveryLng ?? 85.2818),
          status: "created" as const,
          createdAt: new Date().toISOString(),
        };
        state.trips.unshift(next);
        return okEnvelope(next as unknown as TRes);
      }
      if (method === "PUT" && id) {
        state.trips = state.trips.map((t) =>
          t.tripId === id ? { ...t, ...body } : t
        );
        return okEnvelope({ updated: true } as unknown as TRes);
      }
    }

    // ORDERS, BIDS & CONTRACTS
    if (path.startsWith("order/contract") || path.startsWith("order/digital-contract")) {
      const id = extractId(path);
      if (path.includes("digital-contract")) {
        if (method === "GET") {
          return okEnvelope(
            (id
              ? state.digitalContracts.find((d) => d.digitalContractId === id) ?? state.digitalContracts[0]
              : state.digitalContracts) as unknown as TRes
          );
        }
        if (method === "POST" || method === "PUT") {
          const item = {
            digitalContractId: id ?? Date.now() % 100000,
            title: String(body.title ?? "Digital Contract"),
            template: String(body.template ?? "<p>Updated contract</p>"),
            version: String(body.version ?? "2.5"),
            isActive: true,
            updatedAt: new Date().toISOString(),
          };
          state.digitalContracts = [item];
          return okEnvelope(item as unknown as TRes);
        }
      }
      if (method === "GET") {
        if (id) {
          const found = state.contracts.find((c) => c.contractId === id);
          return found
            ? okEnvelope(found as unknown as TRes)
            : errEnvelope("NOT_FOUND", "Contract not found.");
        }
        const paged = paginate(state.contracts, query);
        return okEnvelope(paged.data as unknown as TRes, paged.meta);
      }
      if (method === "POST") {
        if (body.contractId) {
          const cid = Number(body.contractId);
          state.contracts = state.contracts.map((c) =>
            c.contractId === cid ? { ...c, ...body, contractId: cid } : c
          );
          return okEnvelope({ updated: true, contractId: cid } as unknown as TRes);
        }
        const next = {
          contractId: Date.now() % 100000,
          contractNumber: `CNT-2026-${Math.floor(100 + Math.random() * 900)}`,
          contractType: (body.contractType as "SHIPPER" | "VEHICLE_OWNER" | "FIXED_VEHICLE" | "VARIABLE_VEHICLE") ?? "SHIPPER",
          partyName: String(body.partyName ?? "New Contracting Party"),
          startDate: String(body.startDate ?? "2026-12-25"),
          endDate: String(body.endDate ?? "2027-12-25"),
          status: "ACTIVE" as const,
          createdAt: new Date().toISOString(),
        };
        state.contracts.unshift(next);
        return okEnvelope(next as unknown as TRes);
      }
      if (method === "PUT" && id) {
        state.contracts = state.contracts.map((c) =>
          c.contractId === id ? { ...c, ...body } : c
        );
        return okEnvelope({ updated: true } as unknown as TRes);
      }
    }

    if (path.startsWith("order/bid-request") || path === "order/requestandorder" || path.startsWith("order/request/")) {
      const id = extractId(path);
      if (method === "GET") {
        if (id) {
          const found = state.bidRequests.find((b) => b.bidRequestId === id);
          return found
            ? okEnvelope(found as unknown as TRes)
            : errEnvelope("NOT_FOUND", "Bid request not found.");
        }
        const statusRaw = query.status ? String(query.status).toLowerCase().trim() : "";
        let source = state.bidRequests;
        if (statusRaw) {
          const tokens = statusRaw.split(",").map((s) => s.trim()).filter(Boolean);
          const wanted = new Set<string>();
          for (const tok of tokens) {
            if (tok === "created" || tok === "bidding_in_progress" || tok === "canceled_by_vehicle_owner" || tok === "new") {
              wanted.add("NEW");
            } else if (
              tok === "bidding_accepted" ||
              tok === "acknowledge_pending_of_bidder" ||
              tok === "acknowledge_pending_of_shipper" ||
              tok === "accepted" ||
              tok === "payment_accepted" ||
              tok === "paid"
            ) {
              wanted.add("ACCEPTED");
              wanted.add("PAID");
            } else if (tok === "expired") {
              wanted.add("EXPIRED");
            } else if (tok === "canceled_by_shipper" || tok === "cancelled") {
              wanted.add("CANCELLED");
            } else {
              wanted.add(tok.toUpperCase());
            }
          }
          if (wanted.size > 0) {
            source = state.bidRequests.filter((b) => wanted.has(b.status.toUpperCase()));
          }
        } else if (path === "order/bid-request/new") {
          source = state.bidRequests.filter((b) => b.status === "NEW");
        }
        const paged = paginate(source, query);
        return okEnvelope(paged.data as unknown as TRes, paged.meta);
      }
      if (method === "POST") {
        if (body.contractId) {
          const cid = Number(body.contractId);
          state.contracts = state.contracts.map((c) =>
            c.contractId === cid ? { ...c, ...body, contractId: cid } : c
          );
          return okEnvelope({ updated: true, contractId: cid } as unknown as TRes);
        }
        const next = {
          bidRequestId: Date.now() % 100000,
          orderId: Number(body.orderId ?? 902),
          orderCode: "ORD-2026-0902",
          vehicleSpecificationId: 802,
          vehicleTypeName: String(body.vehicleTypeName ?? "10-Wheeler Open Truck (18 Ton)"),
          shipperName: currentUser.profile.user.company?.companyName ?? "Himalayan Cement & Steel Distributors",
          pickupLocation: String(body.pickupLocation ?? "Birgunj"),
          deliveryLocation: String(body.deliveryLocation ?? "Kathmandu"),
          pickupDate: "2026-12-28",
          deliveryDate: "2026-12-29",
          weight: Number(body.weight ?? 18),
          unitName: "Ton",
          offerPrice: Number(body.offerPrice ?? 70000),
          bidCount: 0,
          status: "NEW" as const,
          expiresAt: "2026-12-30T18:00:00Z",
          createdAt: new Date().toISOString(),
        };
        state.bidRequests.unshift(next);
        return okEnvelope(next as unknown as TRes);
      }
    }

    if (path === "order/bids" || path === "order/bid-history" || path === "order/rebid" || path.startsWith("order/accept-bid")) {
      if (method === "GET") {
        const paged = paginate(state.bids, query);
        return okEnvelope(paged.data as unknown as TRes, paged.meta);
      }
      if (method === "POST" || method === "PUT") {
        const bidId = extractId(path);
        if (bidId && path.startsWith("order/accept-bid")) {
          state.bids = state.bids.map((b) =>
            b.bidId === bidId ? { ...b, status: "ACCEPTED" } : b
          );
          return okEnvelope({ accepted: true, bidId } as unknown as TRes);
        }
        const next = {
          bidId: Date.now() % 100000,
          bidRequestId: Number(body.bidRequestId ?? 601),
          orderId: Number(body.orderId ?? 902),
          vehicleOwnerId: 201,
          vehicleOwnerName: currentUser.profile.user.company?.companyName ?? "Narayani Freight Carriers",
          vehicleId: Number(body.vehicleId ?? 501),
          vehicleNumber: String(body.vehicleNumber ?? "Ma Pra-03-001-Kha-4821"),
          bidAmount: Number(body.bidAmount ?? 78000),
          status: "PENDING" as const,
          remarks: String(body.remarks ?? ""),
          createdAt: new Date().toISOString(),
        };
        state.bids.unshift(next);
        return okEnvelope(next as unknown as TRes);
      }
    }

    if (path.startsWith("order/paid-bid/cancel")) {
      const list = state.bids.filter((b) => b.status === "CANCELLED");
      const paged = paginate(list, query);
      return okEnvelope(paged.data as unknown as TRes, paged.meta);
    }

    if (method === "PUT" && path.startsWith("order/extend-expiry-time/")) {
      return okEnvelope({ extended: true } as unknown as TRes);
    }

    if (path === "order" || path.startsWith("order/")) {
      const id = extractId(path);
      if (method === "GET") {
        if (id && !path.includes("report")) {
          const found = state.orders.find((o) => o.orderId === id);
          return found
            ? okEnvelope(found as unknown as TRes)
            : errEnvelope("NOT_FOUND", "Order not found.");
        }
        const statusFilter = query.status ? String(query.status).toUpperCase() : null;
        const filtered = statusFilter
          ? state.orders.filter((o) => o.status === statusFilter)
          : state.orders;
        const paged = paginate(filtered, query);
        return okEnvelope(paged.data as unknown as TRes, paged.meta);
      }
      if (method === "POST") {
        if (body.contractId) {
          const cid = Number(body.contractId);
          state.contracts = state.contracts.map((c) =>
            c.contractId === cid ? { ...c, ...body, contractId: cid } : c
          );
          return okEnvelope({ updated: true, contractId: cid } as unknown as TRes);
        }
        const next = {
          orderId: Date.now() % 100000,
          orderCode: `ORD-2026-${Math.floor(1000 + Math.random() * 9000)}`,
          shipperId: 101,
          shipperName: currentUser.profile.user.company?.companyName ?? "Himalayan Cement & Steel Distributors",
          status: (body.status as "NEW" | "DRAFT") ?? "NEW",
          shipmentMaterials: (body.shipmentMaterials as string[]) ?? ["Construction Materials"],
          shipmentNature: (body.shipmentNature as string[]) ?? ["Stackable"],
          totalWeight: Number(body.totalWeight ?? 18),
          unitName: String(body.unitName ?? "Ton"),
          estimatedPrice: Number(body.estimatedPrice ?? 65000),
          pickup: (body.pickup as typeof state.orders[0]["pickup"]) ?? state.orders[0].pickup,
          delivery: (body.delivery as typeof state.orders[0]["delivery"]) ?? state.orders[0].delivery,
          vehicleSpecifications:
            (body.vehicleSpecifications as typeof state.orders[0]["vehicleSpecifications"]) ??
            state.orders[0].vehicleSpecifications,
          createdAt: new Date().toISOString(),
        };
        state.orders.unshift(next);
        return okEnvelope(next as unknown as TRes);
      }
      if (method === "PUT" && id) {
        state.orders = state.orders.map((o) =>
          o.orderId === id ? { ...o, ...body } : o
        );
        return okEnvelope({ updated: true } as unknown as TRes);
      }
      if (method === "DELETE" && id) {
        state.orders = state.orders.filter((o) => o.orderId !== id);
        return okEnvelope({ deleted: true } as unknown as TRes);
      }
    }

    // USERS, ROLES, DRIVERS, SHIPPERS, VEHICLE OWNERS
    if (path.startsWith("users/driver")) {
      const id = extractId(path);
      if (method === "GET") {
        if (id && path !== "users/drivers") {
          const found = state.drivers.find((d) => d.driverId === id);
          return found ? okEnvelope(found as unknown as TRes) : errEnvelope("NOT_FOUND", "Driver not found.");
        }
        const paged = paginate(state.drivers, query);
        return okEnvelope(paged.data as unknown as TRes, paged.meta);
      }
      if (method === "POST") {
        if (body.contractId) {
          const cid = Number(body.contractId);
          state.contracts = state.contracts.map((c) =>
            c.contractId === cid ? { ...c, ...body, contractId: cid } : c
          );
          return okEnvelope({ updated: true, contractId: cid } as unknown as TRes);
        }
        const next = {
          driverId: Date.now() % 100000,
          firstName: String(body.firstName ?? "New"),
          lastName: String(body.lastName ?? "Driver"),
          fullName: `${body.firstName ?? "New"} ${body.lastName ?? "Driver"}`,
          contactNumber: String(body.contactNumber ?? "9841000099"),
          licenseNumber: String(body.licenseNumber ?? "03-01-009988"),
          status: "ACTIVE" as const,
          createdAt: new Date().toISOString(),
        };
        state.drivers.unshift(next);
        return okEnvelope(next as unknown as TRes);
      }
      if (method === "PUT" && id) {
        state.drivers = state.drivers.map((d) => (d.driverId === id ? { ...d, ...body } : d));
        return okEnvelope({ updated: true } as unknown as TRes);
      }
      if (method === "DELETE" && id) {
        state.drivers = state.drivers.filter((d) => d.driverId !== id);
        return okEnvelope({ deleted: true } as unknown as TRes);
      }
    }

    if (path.startsWith("users/shipper")) {
      const id = extractId(path);
      if (method === "GET") {
        if (id && path !== "users/shipper/list") {
          const found = state.shippers.find((s) => s.shipperId === id);
          return found ? okEnvelope(found as unknown as TRes) : errEnvelope("NOT_FOUND", "Shipper not found.");
        }
        const paged = paginate(state.shippers, query);
        return okEnvelope(paged.data as unknown as TRes, paged.meta);
      }
    }

    if (
      path.startsWith("auth/vehicle-owners") ||
      path.startsWith("users/tqms-user") ||
      (path.startsWith("users/tqms/") && path.endsWith("/review")) ||
      path.startsWith("vehicle/tqms-owner-approval")
    ) {
      const id = extractId(path);
      if (method === "GET") {
        if (id) {
          const found = state.vehicleOwners.find((vo) => vo.vehicleOwnerId === id);
          return found
            ? okEnvelope(found as unknown as TRes)
            : errEnvelope("NOT_FOUND", "Vehicle owner not found.");
        }
        const paged = paginate(state.vehicleOwners, query);
        return okEnvelope(paged.data as unknown as TRes, paged.meta);
      }
      if (method === "PUT" || method === "POST") {
        const targetId = Number(body.vehicleOwnerId ?? id ?? 0);
        const approved = body.tqmsVerified !== false && body.status !== "REJECTED";
        state.vehicleOwners = state.vehicleOwners.map((vo) =>
          targetId === 0 || vo.vehicleOwnerId === targetId
            ? {
                ...vo,
                tqmsVerified: approved,
                isApproved: approved,
                status: approved ? "ACTIVE" : "INACTIVE",
              }
            : vo
        );
        return okEnvelope({ updated: true } as unknown as TRes);
      }
    }

    if (path === "users/account-approval" || path.startsWith("users/account-approval/")) {
      const id = extractId(path);
      if (method === "GET") {
        const users = state.users.map((u) => u.profile.user);
        const paged = paginate(users, query);
        return okEnvelope(paged.data as unknown as TRes, paged.meta);
      }
      if (method === "POST" || method === "PUT") {
        const targetUserId = Number(body.userId ?? id ?? 0);
        const isApproved =
          body.isApproved !== undefined
            ? Boolean(body.isApproved)
            : String(body.status ?? "").toLowerCase() !== "rejected";
        for (const u of state.users) {
          if (targetUserId === 0 || u.profile.user.userId === targetUserId) {
            u.profile.user.isApproved = isApproved;
          }
        }
        return okEnvelope({ updated: true, userId: targetUserId, isApproved } as unknown as TRes);
      }
    }

    if (path === "roles/permissions") {
      return okEnvelope(state.roles[0].permissions as unknown as TRes);
    }

    if (path === "roles" || path.startsWith("roles/")) {
      const id = extractId(path);
      if (method === "GET") {
        if (id) {
          const found = state.roles.find((r) => r.roleId === id);
          return found ? okEnvelope(found as unknown as TRes) : errEnvelope("NOT_FOUND", "Role not found.");
        }
        const paged = paginate(state.roles, query);
        return okEnvelope(paged.data as unknown as TRes, paged.meta);
      }
      if (method === "POST") {
        if (body.contractId) {
          const cid = Number(body.contractId);
          state.contracts = state.contracts.map((c) =>
            c.contractId === cid ? { ...c, ...body, contractId: cid } : c
          );
          return okEnvelope({ updated: true, contractId: cid } as unknown as TRes);
        }
        const next = {
          roleId: Date.now() % 100000,
          roleName: String(body.roleName ?? "Custom Role"),
          roleCode: String(body.roleCode ?? `CUSTOM_${Date.now() % 1000}`),
          description: String(body.description ?? ""),
          systemDefault: 0,
          permissions: (body.permissions as string[]) ?? [],
          userCount: 0,
        };
        state.roles.push(next);
        return okEnvelope(next as unknown as TRes);
      }
      if (method === "PUT") {
        const roleId = Number(body.roleId ?? id ?? 1);
        state.roles = state.roles.map((r) =>
          r.roleId === roleId ? { ...r, permissions: (body.permissions as string[]) ?? r.permissions } : r
        );
        return okEnvelope({ updated: true } as unknown as TRes);
      }
      if (method === "DELETE" && id) {
        state.roles = state.roles.filter((r) => r.roleId !== id);
        return okEnvelope({ deleted: true } as unknown as TRes);
      }
    }

    if (path === "users/tqms-hash" && method === "POST") {
      return okEnvelope({ hash: `TQMS-MOCK-${Date.now().toString(36).toUpperCase()}` } as unknown as TRes);
    }

    if (path.startsWith("users/get-user/")) {
      const id = extractId(path);
      const shipper = id ? state.shippers.find((s) => s.shipperId === id) : undefined;
      if (shipper) return okEnvelope(shipper as unknown as TRes);
      const user = id ? state.users.find((u) => u.profile.user.userId === id) : undefined;
      return user
        ? okEnvelope(user.profile.user as unknown as TRes)
        : errEnvelope("NOT_FOUND", "User not found.");
    }

    if (path === "users" || path.startsWith("users/")) {
      const id = extractId(path);
      if (method === "GET") {
        if (
          id &&
          !path.includes("cooling") &&
          !path.includes("account-approval") &&
          !path.includes("platform-admins")
        ) {
          const found = state.users.find((u) => u.profile.user.userId === id);
          return found
            ? okEnvelope(found.profile.user as unknown as TRes)
            : errEnvelope("NOT_FOUND", "User not found.");
        }
        const users = state.users.map((u) => u.profile.user);
        const paged = paginate(users, query);
        return okEnvelope(paged.data as unknown as TRes, paged.meta);
      }
      if (method === "POST") {
        return okEnvelope({ created: true } as unknown as TRes);
      }
      if (method === "PUT") {
        return okEnvelope({ updated: true } as unknown as TRes);
      }
      if (method === "DELETE") {
        return okEnvelope({ deleted: true } as unknown as TRes);
      }
    }

    // SUBSCRIPTIONS, PAYMENTS, REFUNDS, PROMOTIONS, CONTENT, RULES
    if (path.includes("refund")) {
      const id = extractId(path);
      if (method === "GET") {
        const refundType = query.refundType ? String(query.refundType) : null;
        const filtered = refundType
          ? state.refunds.filter((r) => r.refundType === refundType)
          : state.refunds;
        const paged = paginate(filtered, query);
        return okEnvelope(paged.data as unknown as TRes, paged.meta);
      }
      if (method === "POST") {
        const isPointRefund = path === "refund/point" || path.includes("point-refund");
        const amount = isPointRefund
          ? Number(body.points ?? 0) * 10 || Number(body.amount ?? 500)
          : Number(body.amount ?? 1000);
        const next = {
          refundId: Date.now() % 100000,
          refundType: isPointRefund
            ? ("POINT_REFUND" as const)
            : ((body.refundType as
                | "TRANSACTION_CANCELLATION"
                | "SUBSCRIPTION_CANCELLATION"
                | "POINT_REFUND") ?? "TRANSACTION_CANCELLATION"),
          requesterName:
            currentUser.profile.user.company?.companyName ??
            `${currentUser.profile.user.firstName} ${currentUser.profile.user.lastName}`.trim(),
          referenceCode: String(body.referenceCode ?? `REF-${Date.now() % 10000}`),
          amount,
          reason: String(body.reason ?? "User requested refund"),
          status: "PENDING" as const,
          createdAt: new Date().toISOString(),
        };
        state.refunds.unshift(next);
        return okEnvelope(next as unknown as TRes);
      }
      if (method === "PUT") {
        const targetId = id ?? Number(body.refundId ?? body.id ?? 0);
        state.refunds = state.refunds.map((r) =>
          r.refundId === targetId
            ? {
                ...r,
                status:
                  (body.status as "PENDING" | "APPROVED" | "REJECTED" | "PROCESSED") ??
                  "APPROVED",
              }
            : r
        );
        return okEnvelope({ updated: true } as unknown as TRes);
      }
      return okEnvelope({ updated: true } as unknown as TRes);
    }

    if (path.startsWith("subscription/")) {
      if (method === "GET") {
        return okEnvelope(state.subscriptions as unknown as TRes);
      }
      return okEnvelope({ updated: true } as unknown as TRes);
    }

    if (path.startsWith("payment/creditor/validation")) {
      return okEnvelope(
        {
          validationTraceId: String(query.validationTraceId ?? query.TXNID ?? "TRACE-2026-1001"),
          status: "COMPLETED",
          amount: 68500,
          partner: "CONNECT_IPS",
          verifiedAt: new Date().toISOString(),
        } as unknown as TRes
      );
    }

    if (path.startsWith("payment/")) {
      if (path === "payment/payment-partners" && method === "GET") {
        return okEnvelope([] as unknown as TRes);
      }
      if (
        path === "payment/tax-rate" &&
        method === "PUT"
      ) {
        state.rules = { ...state.rules, ...body };
        return okEnvelope(state.rules as unknown as TRes);
      }
      if (method === "GET") {
        const paged = paginate(state.payments, query);
        return okEnvelope(paged.data as unknown as TRes, paged.meta);
      }
      return okEnvelope(
        {
          validationTraceId: `TRACE-${Date.now()}`,
          status: "PENDING",
          redirectUrl: "/transaction-payment/payment-completed?validationTraceId=TRACE-2026-1001",
        } as unknown as TRes
      );
    }

    if (path.startsWith("promotion/")) {
      const id = extractId(path);
      if (method === "GET") {
        if (id) {
          const found = state.promotions.find((p) => p.promotionId === id);
          return found ? okEnvelope(found as unknown as TRes) : errEnvelope("NOT_FOUND", "Promotion not found.");
        }
        const paged = paginate(state.promotions, query);
        return okEnvelope(paged.data as unknown as TRes, paged.meta);
      }
      if (method === "POST") {
        if (body.contractId) {
          const cid = Number(body.contractId);
          state.contracts = state.contracts.map((c) =>
            c.contractId === cid ? { ...c, ...body, contractId: cid } : c
          );
          return okEnvelope({ updated: true, contractId: cid } as unknown as TRes);
        }
        const rawType = String(body.promotionType ?? body.discountType ?? "PERCENTAGE")
          .trim()
          .toUpperCase();
        const discountType: "PERCENTAGE" | "FLAT" =
          rawType === "PERCENTAGE" || rawType === "PERCENT" ? "PERCENTAGE" : "FLAT";
        const maxDiscountRaw = body.maxDiscountAmount ?? body.maxDiscount;
        const minOrderRaw = body.minTransactionAmount ?? body.minOrderAmount;
        const usageLimitRaw = body.perUserLimit ?? body.usageLimit;
        const isActive =
          "isActive" in body
            ? Boolean(body.isActive)
            : String(body.status ?? "ACTIVE").toUpperCase() !== "INACTIVE";
        const next = {
          promotionId: Date.now() % 100000,
          code: String(body.code ?? "NEWPROMO"),
          title: String(body.promotionName ?? body.title ?? "New Promo"),
          discountType,
          discountValue: Number(body.discountValue ?? 10),
          ...(maxDiscountRaw !== undefined ? { maxDiscount: Number(maxDiscountRaw) } : {}),
          ...(minOrderRaw !== undefined ? { minOrderAmount: Number(minOrderRaw) } : {}),
          ...(usageLimitRaw !== undefined ? { usageLimit: Number(usageLimitRaw) } : {}),
          validFrom: String(body.startDate ?? body.validFrom ?? "2026-12-25"),
          validTo: String(body.endDate ?? body.validTo ?? "2027-03-31"),
          usedCount: 0,
          status: (isActive ? "ACTIVE" : "INACTIVE") as "ACTIVE" | "INACTIVE",
        };
        state.promotions.unshift(next);
        return okEnvelope(next as unknown as TRes);
      }
      if (method === "PUT" && id) {
        state.promotions = state.promotions.map((p) => {
          if (p.promotionId !== id) return p;
          const rawType = body.promotionType ?? body.discountType;
          const discountType: "PERCENTAGE" | "FLAT" = rawType
            ? String(rawType).toUpperCase().startsWith("PERCENT")
              ? "PERCENTAGE"
              : "FLAT"
            : p.discountType;
          const maxDiscountRaw = body.maxDiscountAmount ?? body.maxDiscount;
          const minOrderRaw = body.minTransactionAmount ?? body.minOrderAmount;
          const usageLimitRaw = body.perUserLimit ?? body.usageLimit;
          const status =
            "isActive" in body
              ? (Boolean(body.isActive) ? "ACTIVE" : "INACTIVE")
              : ((body.status as "ACTIVE" | "INACTIVE" | "EXPIRED") ?? p.status);
          return {
            ...p,
            ...body,
            title: String(body.promotionName ?? body.title ?? p.title),
            discountType,
            ...(maxDiscountRaw !== undefined ? { maxDiscount: Number(maxDiscountRaw) } : {}),
            ...(minOrderRaw !== undefined ? { minOrderAmount: Number(minOrderRaw) } : {}),
            ...(usageLimitRaw !== undefined ? { usageLimit: Number(usageLimitRaw) } : {}),
            validFrom: String(body.startDate ?? body.validFrom ?? p.validFrom),
            validTo: String(body.endDate ?? body.validTo ?? p.validTo),
            status,
          };
        });
        return okEnvelope({ updated: true } as unknown as TRes);
      }
    }

    if (path === "content" || path.startsWith("content/")) {
      const id = extractId(path);
      if (method === "GET") {
        if (id) {
          const found = state.contents.find((c) => c.contentId === id);
          return found ? okEnvelope(found as unknown as TRes) : errEnvelope("NOT_FOUND", "Content not found.");
        }
        const paged = paginate(state.contents, query);
        return okEnvelope(paged.data as unknown as TRes, paged.meta);
      }
      if (method === "POST") {
        if (body.contractId) {
          const cid = Number(body.contractId);
          state.contracts = state.contracts.map((c) =>
            c.contractId === cid ? { ...c, ...body, contractId: cid } : c
          );
          return okEnvelope({ updated: true, contractId: cid } as unknown as TRes);
        }
        const next = {
          contentId: Date.now() % 100000,
          contentType: (body.contentType as "TUTORIAL" | "PROMOTIONAL") ?? "TUTORIAL",
          title: String(body.title ?? "New Content"),
          description: String(body.description ?? ""),
          targetAudience: "ALL" as const,
          status: "PUBLISHED" as const,
          createdAt: new Date().toISOString(),
        };
        state.contents.unshift(next);
        return okEnvelope(next as unknown as TRes);
      }
    }

    if (
      path.startsWith("rule/") ||
      path.startsWith("vehicle/speed-limit") ||
      path.startsWith("vehicle/document-expiry-day") ||
      path.startsWith("order/apply-estimated-fare") ||
      path.startsWith("order/matching-criteria") ||
      path.startsWith("order/transaction-policy")
    ) {
      if (method === "GET") {
        return okEnvelope(state.rules as unknown as TRes);
      }
      state.rules = { ...state.rules, ...body };
      return okEnvelope(state.rules as unknown as TRes);
    }

    if (path.startsWith("media/upload") || path.startsWith("vehicle/upload") || path.startsWith("order/upload")) {
      return okEnvelope(
        {
          fileUrl: "/images/vehicleImg.png",
          fileName: "uploaded-document.png",
          uploadedAt: new Date().toISOString(),
        } as unknown as TRes
      );
    }

    // Default graceful mock response for report/sync endpoints
    return okEnvelope([] as unknown as TRes, { page: 1, limit: 10, total: 0, hasNextPage: false });
  }
}
