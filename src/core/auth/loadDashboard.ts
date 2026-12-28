import { getRestAdapter } from "@/core/adapters/factory";
import { getAuthenticatedBffContext } from "@/core/auth/bffSessionHelper";
import { getPrimaryRoleCode } from "@/core/auth/rbac";
import { makeGeoKey, reverseGeocodeBatch } from "@/core/cache/geoCache";
import type { DashboardSummaryDto } from "@/core/contracts/domain";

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

  const res = await adapter.request<undefined, Partial<DashboardSummaryDto>>("GET", dashboardPath, {
    ctx: { accessToken: ctx.accessToken },
  });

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

  // Map live Rust dashboard/platform-admin shape: { summary, no_of_vehicles, delivery_rate }
  if (
    kpis.length === 0 &&
    (rawObj.summary || rawObj.no_of_vehicles || rawObj.delivery_rate)
  ) {
    const summary =
      rawObj.summary && typeof rawObj.summary === "object"
        ? (rawObj.summary as Record<string, unknown>)
        : {};
    const vehicles =
      rawObj.no_of_vehicles && typeof rawObj.no_of_vehicles === "object"
        ? (rawObj.no_of_vehicles as Record<string, unknown>)
        : {};
    const delivery =
      rawObj.delivery_rate && typeof rawObj.delivery_rate === "object"
        ? (rawObj.delivery_rate as Record<string, unknown>)
        : {};

    const activeUsers = Number(summary.active_users ?? 0);
    const inactiveUsers = Number(summary.inactive_users ?? 0);
    const totalVehicles = Number(vehicles.total ?? 0);
    const availableVehicles = Number(vehicles.available ?? 0);
    const inJobVehicles = Number(vehicles.in_job ?? 0);
    const otherVehicles = Number(vehicles.others ?? 0);
    const totalRequests = Number(delivery.total_requests ?? 0);
    const onTimeRate = Number(delivery.on_time_rate ?? 0);
    const onTime = Number(delivery.on_time ?? 0);
    const delayed = Number(delivery.delayed ?? 0);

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

    if (vehicleStatusBreakdown.length === 0) {
      vehicleStatusBreakdown = [
        { label: "Available", count: availableVehicles },
        { label: "In Job", count: inJobVehicles },
        { label: "Others", count: otherVehicles },
      ];
    }
  }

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
    vehicleLocations: Array.isArray(raw.vehicleLocations) ? raw.vehicleLocations : [],
    ongoingTrips: Array.isArray(raw.ongoingTrips) ? raw.ongoingTrips : [],
    recentOrders: Array.isArray(raw.recentOrders) ? raw.recentOrders : [],
    announcements: Array.isArray(raw.announcements) ? raw.announcements : [],
  };

  const coordsToResolve = data.ongoingTrips.flatMap((trip) => {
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
