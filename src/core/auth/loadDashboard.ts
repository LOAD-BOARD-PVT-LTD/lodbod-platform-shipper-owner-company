import { getRestAdapter } from "@/core/adapters/factory";
import { getAuthenticatedBffContext } from "@/core/auth/bffSessionHelper";
import { getPrimaryRoleCode } from "@/core/auth/rbac";
import { makeGeoKey, reverseGeocodeBatch } from "@/core/cache/geoCache";
import type {
  DashboardDriverSummaryItem,
  DashboardShipperSummaryItem,
  DashboardSummaryDto,
  DashboardTripSummaryItem,
  DashboardVehicleOwnerSummaryItem,
  TripDto,
  VehicleLocationPoint,
} from "@/core/contracts/domain";

function unwrapArray(payload: unknown, keys: string[] = []): Record<string, unknown>[] {
  if (Array.isArray(payload)) {
    return payload.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"));
  }
  if (payload && typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    for (const k of [...keys, "items", "rows", "data", "list", "results"]) {
      if (Array.isArray(obj[k])) {
        return (obj[k] as unknown[]).filter(
          (x): x is Record<string, unknown> => Boolean(x && typeof x === "object")
        );
      }
    }
  }
  return [];
}

function asStr(v: unknown, fallback = ""): string {
  if (typeof v === "string") return v.trim() || fallback;
  if (v === null || v === undefined) return fallback;
  return String(v).trim() || fallback;
}

function asNum(v: unknown, fallback = 0): number {
  if (v === null || v === undefined || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function fullNameFromObj(o: Record<string, unknown>, fallback = "—"): string {
  const company = o.company && typeof o.company === "object" ? (o.company as Record<string, unknown>) : null;
  const explicit = asStr(o.fullName ?? o.full_name ?? o.name ?? o.companyName ?? o.company_name ?? company?.companyName ?? company?.company_name);
  if (explicit) return explicit;
  const parts = [asStr(o.firstName ?? o.first_name), asStr(o.middleName ?? o.middle_name), asStr(o.lastName ?? o.last_name)].filter(Boolean);
  return parts.length > 0 ? parts.join(" ") : fallback;
}

function normalizeVehicleLocationsList(payload: unknown): VehicleLocationPoint[] {
  return unwrapArray(payload, ["locations", "vehicles", "vehicleLocations"])
    .map((o) => ({
      vehicleId: asNum(o.vehicleId ?? o.vehicle_id ?? o.id),
      vehicleNumber: asStr(o.vehicleNumber ?? o.vehicle_number, "—"),
      vehicleTypeName: asStr(o.vehicleTypeName ?? o.vehicle_type_name) || undefined,
      driverId: o.driverId !== undefined && o.driverId !== null ? asNum(o.driverId) : o.driver_id !== undefined && o.driver_id !== null ? asNum(o.driver_id) : null,
      driverName: asStr(o.driverName ?? o.driver_name) || null,
      driverContact: asStr(o.driverContact ?? o.driver_contact) || null,
      vehicleOwnerName: asStr(o.vehicleOwnerName ?? o.vehicle_owner_name) || null,
      latitude: asNum(o.latitude ?? o.lat, Number.NaN),
      longitude: asNum(o.longitude ?? o.lng ?? o.lon, Number.NaN),
      speed: asNum(o.speed),
      heading: asNum(o.heading),
      status: asStr(o.status ?? o.vehicleStatus ?? o.vehicle_status, "PARK").toUpperCase(),
      tripId: o.tripId !== undefined && o.tripId !== null ? asNum(o.tripId) : o.trip_id !== undefined && o.trip_id !== null ? asNum(o.trip_id) : null,
      tripStatus: asStr(o.tripStatus ?? o.trip_status) || null,
      locationReach: typeof (o.locationReach ?? o.location_reach) === "boolean" ? Boolean(o.locationReach ?? o.location_reach) : undefined,
      lastUpdated: asStr(o.lastUpdated ?? o.last_updated ?? o.updatedAt ?? o.updated_at, new Date().toISOString()),
    }))
    .filter((v) => Number.isFinite(v.latitude) && Number.isFinite(v.longitude));
}

function normalizeVehicleOwnerSummary(payload: unknown): DashboardVehicleOwnerSummaryItem[] {
  return unwrapArray(payload, ["vehicleOwners", "vehicle_owners", "owners"]).slice(0, 10).map((o, idx) => {
    const user = o.user && typeof o.user === "object" ? (o.user as Record<string, unknown>) : o;
    const isApproved = o.isApproved ?? o.is_approved ?? user.isApproved ?? user.is_approved;
    const rawStatus = asStr(o.status ?? user.status ?? user.accountStatus ?? user.account_status);
    return {
      id: asNum(o.vehicleOwnerId ?? o.vehicle_owner_id ?? o.userId ?? o.user_id ?? o.id, idx + 1),
      name: fullNameFromObj(user, fullNameFromObj(o)),
      contactNumber: asStr(o.contactNumber ?? o.contact_number ?? user.contactNumber ?? user.contact_number, "—"),
      ownerType: asStr(
        o.ownerType ?? o.owner_type ?? o.businessType ?? o.business_type ?? (o.companyName || o.company_name ? "COMPANY" : "INDIVIDUAL"),
        "INDIVIDUAL"
      ).toUpperCase(),
      status: rawStatus ? rawStatus.toUpperCase() : isApproved === false ? "PENDING" : "ACTIVE",
    };
  });
}

function normalizeTripSummary(payload: unknown): {
  summary: DashboardTripSummaryItem[];
  trips: TripDto[];
} {
  const rows = unwrapArray(payload, ["trips"]).slice(0, 10);
  const summary: DashboardTripSummaryItem[] = rows.map((o, idx) => {
    const veh = o.vehicle && typeof o.vehicle === "object" ? (o.vehicle as Record<string, unknown>) : {};
    return {
      id: asNum(o.tripId ?? o.trip_id ?? o.id, idx + 1),
      tripNumber: asStr(o.tripCode ?? o.trip_code ?? o.tripNumber ?? o.trip_number, `TRP-${asNum(o.tripId ?? o.trip_id ?? o.id, idx + 1)}`),
      vehicleNumber: asStr(o.vehicleNumber ?? o.vehicle_number ?? veh.vehicleNumber ?? veh.vehicle_number, "—"),
      from: asStr(o.pickupLocation ?? o.pickup_location ?? o.from ?? o.startDestination ?? o.start_destination, "—"),
      to: asStr(o.deliveryLocation ?? o.delivery_location ?? o.to ?? o.endDestination ?? o.end_destination, "—"),
      tripStatus: asStr(o.status ?? o.tripStatus ?? o.trip_status, "created"),
    };
  });

  const trips: TripDto[] = rows.map((o, idx) => {
    const veh = o.vehicle && typeof o.vehicle === "object" ? (o.vehicle as Record<string, unknown>) : {};
    const drv = o.driver && typeof o.driver === "object" ? (o.driver as Record<string, unknown>) : {};
    const statusRaw = asStr(o.status ?? o.tripStatus ?? o.trip_status, "created").toLowerCase();
    const validStatuses = new Set([
      "created",
      "journey_started",
      "en_route",
      "on_hold",
      "resume_journey",
      "completed",
      "cancelled",
    ]);
    return {
      tripId: asNum(o.tripId ?? o.trip_id ?? o.id, idx + 1),
      tripCode: asStr(o.tripCode ?? o.trip_code ?? o.tripNumber ?? o.trip_number, `TRP-${idx + 1}`),
      orderId: o.orderId !== undefined && o.orderId !== null ? asNum(o.orderId) : null,
      orderCode: asStr(o.orderCode ?? o.order_code ?? o.orderNumber ?? o.order_number) || null,
      vehicleId: asNum(o.vehicleId ?? o.vehicle_id ?? veh.vehicleId ?? veh.vehicle_id),
      vehicleNumber: asStr(o.vehicleNumber ?? o.vehicle_number ?? veh.vehicleNumber ?? veh.vehicle_number, "—"),
      driverId: asNum(o.driverId ?? o.driver_id ?? drv.driverId ?? drv.driver_id),
      driverName: asStr(o.driverName ?? o.driver_name ?? drv.fullName ?? drv.full_name, "—"),
      pickupLocation: asStr(o.pickupLocation ?? o.pickup_location ?? o.from, "—"),
      pickupLat: asNum(o.pickupLat ?? o.pickup_lat, 27.7172),
      pickupLng: asNum(o.pickupLng ?? o.pickup_lng, 85.324),
      deliveryLocation: asStr(o.deliveryLocation ?? o.delivery_location ?? o.to, "—"),
      deliveryLat: asNum(o.deliveryLat ?? o.delivery_lat, 27.671),
      deliveryLng: asNum(o.deliveryLng ?? o.delivery_lng, 85.4298),
      status: (validStatuses.has(statusRaw) ? statusRaw : "created") as TripDto["status"],
      createdAt: asStr(o.createdAt ?? o.created_at, new Date().toISOString()),
    };
  });

  return { summary, trips };
}

function normalizeShipperSummary(payload: unknown): DashboardShipperSummaryItem[] {
  return unwrapArray(payload, ["shippers"]).slice(0, 10).map((o, idx) => {
    const user = o.user && typeof o.user === "object" ? (o.user as Record<string, unknown>) : o;
    const isApproved = o.isApproved ?? o.is_approved ?? user.isApproved ?? user.is_approved;
    const rawStatus = asStr(o.status ?? user.status ?? user.accountStatus ?? user.account_status);
    return {
      id: asNum(o.shipperId ?? o.shipper_id ?? o.userId ?? o.user_id ?? o.id, idx + 1),
      name: asStr(o.companyName ?? o.company_name) || fullNameFromObj(user, fullNameFromObj(o)),
      contactNumber: asStr(o.contactNumber ?? o.contact_number ?? user.contactNumber ?? user.contact_number, "—"),
      status: rawStatus ? rawStatus.toUpperCase() : isApproved === false ? "PENDING" : "ACTIVE",
    };
  });
}

function normalizeDriverSummary(payload: unknown): DashboardDriverSummaryItem[] {
  return unwrapArray(payload, ["drivers"]).slice(0, 10).map((o, idx) => {
    const user = o.user && typeof o.user === "object" ? (o.user as Record<string, unknown>) : o;
    const veh = o.vehicle && typeof o.vehicle === "object" ? (o.vehicle as Record<string, unknown>) : {};
    const owner = o.vehicleOwner && typeof o.vehicleOwner === "object" ? (o.vehicleOwner as Record<string, unknown>) : {};
    return {
      id: asNum(o.driverId ?? o.driver_id ?? o.userId ?? o.user_id ?? o.id, idx + 1),
      name: fullNameFromObj(user, fullNameFromObj(o)),
      contactNumber: asStr(o.contactNumber ?? o.contact_number ?? user.contactNumber ?? user.contact_number, "—"),
      assignedVehicle: asStr(o.assignedVehicleNumber ?? o.assigned_vehicle_number ?? o.vehicleNumber ?? o.vehicle_number ?? veh.vehicleNumber ?? veh.vehicle_number, "Unassigned"),
      vehicleOwner: asStr(o.vehicleOwnerName ?? o.vehicle_owner_name ?? owner.companyName ?? owner.company_name ?? owner.fullName, "—"),
      status: asStr(o.status ?? user.status, "ACTIVE").toUpperCase(),
    };
  });
}

export async function loadDashboardData(): Promise<DashboardSummaryDto | null> {
  const ctx = await getAuthenticatedBffContext();
  if (!ctx) return null;

  const roleCode = getPrimaryRoleCode(ctx.session.profile);
  if (!roleCode) {
    return {
      roleCode: "UNASSIGNED",
      kpis: [],
      chartSeries: { labels: [], orders: [], trips: [], revenue: [] },
      vehicleStatusBreakdown: [],
      vehicleLocations: [],
      ongoingTrips: [],
      recentOrders: [],
      announcements: [],
      vehicleOwnerSummary: [],
      tripSummary: [],
      shipperSummary: [],
      driverSummary: [],
    };
  }

  const adapter = getRestAdapter();
  const dashboardPath =
    roleCode === "SHIPPER"
      ? "dashboard/shipper"
      : roleCode === "VEHICLE_OWNER"
      ? "dashboard/vehicle-owner"
      : roleCode.startsWith("STAFF_")
      ? "dashboard/staff"
      : "dashboard/platform-admin";

  const isAdminDashboard = dashboardPath === "dashboard/platform-admin";
  const shouldFetchLocations =
    isAdminDashboard ||
    roleCode === "VEHICLE_OWNER" ||
    Boolean(ctx.session.profile.tripAccess || ctx.session.profile.user.staff?.shipperTripAccess);

  const authCtx = { ctx: { accessToken: ctx.accessToken } };

  const [res, locationsRes, ownersRes, tripsRes, shippersRes, driversRes] = await Promise.all([
    adapter.request<undefined, Partial<DashboardSummaryDto>>("GET", dashboardPath, authCtx),
    shouldFetchLocations
      ? adapter.request<undefined, unknown>("GET", "vehicle/vehicle-locations", {
          ...authCtx,
          query: { page: 1, limit: 50 },
        })
      : Promise.resolve(null),
    isAdminDashboard
      ? adapter.request<undefined, unknown>("GET", "auth/vehicle-owners", {
          ...authCtx,
          query: { page: 1, limit: 10, vehicleCount: false, countBids: false },
        })
      : Promise.resolve(null),
    isAdminDashboard
      ? adapter.request<undefined, unknown>("GET", "trip/v2", {
          ...authCtx,
          query: { page: 1, limit: 10 },
        })
      : Promise.resolve(null),
    isAdminDashboard
      ? adapter.request<undefined, unknown>("GET", "users/shipper/list", {
          ...authCtx,
          query: { page: 1, limit: 10 },
        })
      : Promise.resolve(null),
    isAdminDashboard
      ? adapter.request<undefined, unknown>("GET", "users/drivers", {
          ...authCtx,
          query: { page: 1, limit: 10 },
        })
      : Promise.resolve(null),
  ]);

  if (!res.success || !res.data || typeof res.data !== "object") {
    return null;
  }

  const rawObj = res.data as Record<string, unknown>;
  const raw = res.data;
  const chart =
    raw.chartSeries && typeof raw.chartSeries === "object" ? raw.chartSeries : undefined;

  let kpis = Array.isArray(raw.kpis) ? raw.kpis : [];
  let vehicleStatusBreakdown = Array.isArray(raw.vehicleStatusBreakdown)
    ? raw.vehicleStatusBreakdown
    : [];

  // Map live Rust dashboard shapes ({ summary, no_of_vehicles, delivery_rate } and role variants)
  if (
    kpis.length === 0 &&
    (rawObj.summary || rawObj.no_of_vehicles || rawObj.delivery_rate || rawObj.total_orders !== undefined || rawObj.points !== undefined)
  ) {
    const summary =
      rawObj.summary && typeof rawObj.summary === "object"
        ? (rawObj.summary as Record<string, unknown>)
        : rawObj;
    const vehicles =
      rawObj.no_of_vehicles && typeof rawObj.no_of_vehicles === "object"
        ? (rawObj.no_of_vehicles as Record<string, unknown>)
        : {};
    const delivery =
      rawObj.delivery_rate && typeof rawObj.delivery_rate === "object"
        ? (rawObj.delivery_rate as Record<string, unknown>)
        : {};

    const activeUsers = Number(summary.active_users ?? summary.activeUsers ?? 0);
    const inactiveUsers = Number(summary.inactive_users ?? summary.inactiveUsers ?? 0);
    const totalVehicles = Number(vehicles.total ?? summary.total_vehicles ?? 0);
    const availableVehicles = Number(vehicles.available ?? 0);
    const inJobVehicles = Number(vehicles.in_job ?? 0);
    const otherVehicles = Number(vehicles.others ?? 0);
    const totalRequests = Number(delivery.total_requests ?? summary.total_orders ?? 0);
    const onTimeRate = Number(delivery.on_time_rate ?? 0);
    const onTime = Number(delivery.on_time ?? 0);
    const delayed = Number(delivery.delayed ?? 0);

    if (roleCode === "VEHICLE_OWNER") {
      kpis = [
        {
          key: "total_vehicles",
          label: "Registered Vehicles",
          value: totalVehicles,
          delta: `${availableVehicles} available`,
          tone: "primary",
        },
        {
          key: "active_trips",
          label: "Vehicles In Job",
          value: inJobVehicles,
          delta: `${otherVehicles} parked/other`,
          tone: "success",
        },
        {
          key: "open_bids",
          label: "Active Requests",
          value: totalRequests,
          tone: "info",
        },
        {
          key: "points_balance",
          label: "LODBOD Points",
          value: Number(rawObj.points ?? ctx.session.profile.user.points ?? 0),
          tone: "warning",
        },
      ];
    } else if (roleCode === "SHIPPER" || roleCode.startsWith("STAFF_")) {
      kpis = [
        {
          key: "total_orders",
          label: "Total Requests",
          value: totalRequests,
          tone: "primary",
        },
        {
          key: "on_time_delivery",
          label: "On-Time Delivery Rate",
          value: `${onTimeRate}%`,
          delta: `${onTime} on time / ${delayed} delayed`,
          tone: "success",
        },
        {
          key: "in_job",
          label: "Active Shipments",
          value: inJobVehicles,
          tone: "info",
        },
        {
          key: "completed_orders",
          label: "On-Time Deliveries",
          value: onTime,
          tone: "warning",
        },
      ];
    } else {
      kpis = [
        {
          key: "active_users",
          label: "Active Users",
          value: activeUsers,
          delta: `${inactiveUsers} inactive`,
          tone: "primary",
        },
        {
          key: "total_vehicles",
          label: "Fleet Vehicles",
          value: totalVehicles,
          delta: `${availableVehicles} available`,
          tone: "info",
        },
        {
          key: "active_trips",
          label: "Vehicles In Job",
          value: inJobVehicles,
          delta: `${otherVehicles} others`,
          tone: "warning",
        },
        {
          key: "completed_delivery_rate",
          label: "On-Time Delivery Rate",
          value: `${onTimeRate}%`,
          delta: `${onTime}/${totalRequests} on time (${delayed} delayed)`,
          tone: "success",
        },
      ];
    }

    if (vehicleStatusBreakdown.length === 0 && (availableVehicles || inJobVehicles || otherVehicles)) {
      vehicleStatusBreakdown = [
        { label: "Available", count: availableVehicles },
        { label: "In Job", count: inJobVehicles },
        { label: "Others", count: otherVehicles },
      ];
    }
  }

  const normalizedLocations =
    Array.isArray(raw.vehicleLocations) && raw.vehicleLocations.length > 0
      ? raw.vehicleLocations
      : locationsRes?.success
      ? normalizeVehicleLocationsList(locationsRes.data)
      : [];

  const tripBundle = tripsRes?.success
    ? normalizeTripSummary(tripsRes.data)
    : { summary: [] as DashboardTripSummaryItem[], trips: [] as TripDto[] };

  const vehicleOwnerSummary =
    Array.isArray(raw.vehicleOwnerSummary) && raw.vehicleOwnerSummary.length > 0
      ? raw.vehicleOwnerSummary
      : ownersRes?.success
      ? normalizeVehicleOwnerSummary(ownersRes.data)
      : [];

  const tripSummary =
    Array.isArray(raw.tripSummary) && raw.tripSummary.length > 0
      ? raw.tripSummary
      : tripBundle.summary;

  const shipperSummary =
    Array.isArray(raw.shipperSummary) && raw.shipperSummary.length > 0
      ? raw.shipperSummary
      : shippersRes?.success
      ? normalizeShipperSummary(shippersRes.data)
      : [];

  const driverSummary =
    Array.isArray(raw.driverSummary) && raw.driverSummary.length > 0
      ? raw.driverSummary
      : driversRes?.success
      ? normalizeDriverSummary(driversRes.data)
      : [];

  const ongoingTrips =
    Array.isArray(raw.ongoingTrips) && raw.ongoingTrips.length > 0
      ? raw.ongoingTrips
      : tripBundle.trips.filter((t) =>
          ["created", "journey_started", "en_route", "on_hold", "resume_journey"].includes(t.status)
        );

  const data: DashboardSummaryDto = {
    roleCode: typeof raw.roleCode === "string" && raw.roleCode ? raw.roleCode : roleCode,
    kpis,
    chartSeries: {
      labels: Array.isArray(chart?.labels) ? chart.labels : [],
      orders: Array.isArray(chart?.orders) ? chart.orders : [],
      trips: Array.isArray(chart?.trips) ? chart.trips : [],
      revenue: Array.isArray(chart?.revenue) ? chart.revenue : [],
    },
    vehicleStatusBreakdown,
    vehicleLocations: normalizedLocations,
    ongoingTrips,
    recentOrders: Array.isArray(raw.recentOrders) ? raw.recentOrders : [],
    announcements: Array.isArray(raw.announcements) ? raw.announcements : [],
    vehicleOwnerSummary,
    tripSummary,
    shipperSummary,
    driverSummary,
  };

  const coordsToResolve = data.ongoingTrips.slice(0, 10).flatMap((trip) => {
    const pts: Array<{ lat: number; lng: number }> = [];
    if (
      typeof trip.pickupLat === "number" &&
      Number.isFinite(trip.pickupLat) &&
      typeof trip.pickupLng === "number" &&
      Number.isFinite(trip.pickupLng)
    ) {
      pts.push({ lat: trip.pickupLat, lng: trip.pickupLng });
    }
    if (
      typeof trip.deliveryLat === "number" &&
      Number.isFinite(trip.deliveryLat) &&
      typeof trip.deliveryLng === "number" &&
      Number.isFinite(trip.deliveryLng)
    ) {
      pts.push({ lat: trip.deliveryLat, lng: trip.deliveryLng });
    }
    return pts;
  });

  if (coordsToResolve.length > 0) {
    const resolved = await reverseGeocodeBatch(coordsToResolve);
    const labelMap = new Map(resolved.map((r) => [r.key, r.label]));
    data.ongoingTrips = data.ongoingTrips.map((trip) => ({
      ...trip,
      pickupLabel:
        trip.pickupLabel ||
        (typeof trip.pickupLat === "number" &&
        Number.isFinite(trip.pickupLat) &&
        typeof trip.pickupLng === "number" &&
        Number.isFinite(trip.pickupLng)
          ? labelMap.get(makeGeoKey(trip.pickupLat, trip.pickupLng))
          : undefined) ||
        trip.pickupLocation,
      deliveryLabel:
        trip.deliveryLabel ||
        (typeof trip.deliveryLat === "number" &&
        Number.isFinite(trip.deliveryLat) &&
        typeof trip.deliveryLng === "number" &&
        Number.isFinite(trip.deliveryLng)
          ? labelMap.get(makeGeoKey(trip.deliveryLat, trip.deliveryLng))
          : undefined) ||
        trip.deliveryLocation,
    }));
  }

  return data;
}
