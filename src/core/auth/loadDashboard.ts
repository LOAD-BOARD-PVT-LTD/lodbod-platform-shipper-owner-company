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

  const raw = res.data;
  const chart =
    raw.chartSeries && typeof raw.chartSeries === "object" ? raw.chartSeries : undefined;
  const data: DashboardSummaryDto = {
    roleCode: typeof raw.roleCode === "string" && raw.roleCode ? raw.roleCode : roleCode,
    kpis: Array.isArray(raw.kpis) ? raw.kpis : [],
    chartSeries: {
      labels: Array.isArray(chart?.labels) ? chart.labels : [],
      orders: Array.isArray(chart?.orders) ? chart.orders : [],
      trips: Array.isArray(chart?.trips) ? chart.trips : [],
      revenue: Array.isArray(chart?.revenue) ? chart.revenue : [],
    },
    vehicleStatusBreakdown: Array.isArray(raw.vehicleStatusBreakdown)
      ? raw.vehicleStatusBreakdown
      : [],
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
