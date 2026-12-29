import { getRestAdapter } from "@/core/adapters/factory";
import { getAuthenticatedBffContext } from "@/core/auth/bffSessionHelper";
import { makeGeoKey, reverseGeocodeBatch } from "@/core/cache/geoCache";
import type { GeoCoordinate, TripDto, VehicleLocationPoint } from "@/core/contracts/domain";
import {
  normalizeTrip,
  normalizeVehicleLocation,
} from "@/features/fleet/api/fleetNormalizers";
import { extractListTotal } from "@/features/orders/orderUtils";
import { unwrapList } from "@/features/shared/utils/dataUtils";

async function resolveTripLabelsBatch(trips: TripDto[]): Promise<TripDto[]> {
  if (!trips.length) return [];

  const coords = trips.flatMap((t) => {
    const list: Array<{ lat: number; lng: number }> = [];
    if (Number.isFinite(t.pickupLat) && Number.isFinite(t.pickupLng)) {
      list.push({ lat: t.pickupLat, lng: t.pickupLng });
    }
    if (Number.isFinite(t.deliveryLat) && Number.isFinite(t.deliveryLng)) {
      list.push({ lat: t.deliveryLat, lng: t.deliveryLng });
    }
    return list;
  });

  if (coords.length === 0) return trips;

  const resolved = await reverseGeocodeBatch(coords);
  const labelMap = new Map(resolved.map((r) => [r.key, r.label]));

  return trips.map((trip) => ({
    ...trip,
    pickupLabel:
      trip.pickupLabel ||
      labelMap.get(makeGeoKey(trip.pickupLat, trip.pickupLng)) ||
      trip.pickupLocation,
    deliveryLabel:
      trip.deliveryLabel ||
      labelMap.get(makeGeoKey(trip.deliveryLat, trip.deliveryLng)) ||
      trip.deliveryLocation,
  }));
}

export async function loadTripsWithLabelsServer(options?: {
  completedOnly?: boolean;
  ongoingOnly?: boolean;
  limit?: number;
}): Promise<{ trips: TripDto[]; total: number }> {
  const ctx = await getAuthenticatedBffContext();
  if (!ctx) return { trips: [], total: 0 };

  const adapter = getRestAdapter();
  const path = options?.completedOnly ? "trip/completed-trip" : "trip/v2";
  const res = await adapter.request<undefined, unknown>("GET", path, {
    query: {
      page: 1,
      limit: options?.limit ?? 50,
      ...(options?.ongoingOnly ? { onGoingTrip: true } : {}),
    },
    ctx: { accessToken: ctx.accessToken },
  });

  if (!res.success || !res.data) {
    return { trips: [], total: 0 };
  }

  const normalized = unwrapList<unknown>(res.data, ["items", "trips", "data"]).map(
    normalizeTrip
  );
  const enriched = await resolveTripLabelsBatch(normalized);
  return {
    trips: enriched,
    total: res.meta?.total ?? extractListTotal(res.data, enriched.length),
  };
}

export async function loadTripDetailWithLabelsServer(id: string | number): Promise<{
  trip: TripDto | null;
  routeCoords: GeoCoordinate[];
}> {
  const ctx = await getAuthenticatedBffContext();
  if (!ctx) return { trip: null, routeCoords: [] };

  const adapter = getRestAdapter();
  const [tripRes, coordsRes] = await Promise.all([
    adapter.request<undefined, TripDto>("GET", `trip/${id}`, {
      ctx: { accessToken: ctx.accessToken },
    }),
    adapter.request<undefined, GeoCoordinate[]>("GET", `trip/coords/${id}`, {
      ctx: { accessToken: ctx.accessToken },
    }),
  ]);

  if (!tripRes.success || !tripRes.data) {
    return { trip: null, routeCoords: [] };
  }

  const [enriched] = await resolveTripLabelsBatch([normalizeTrip(tripRes.data)]);
  const coordsList =
    coordsRes.success && coordsRes.data
      ? unwrapList<GeoCoordinate>(coordsRes.data, ["items", "coords", "data"])
      : [];
  const routeCoords =
    coordsList.length > 0
      ? coordsList
      : [
          { lat: enriched.pickupLat, lng: enriched.pickupLng },
          ...(enriched.currentLat && enriched.currentLng
            ? [{ lat: enriched.currentLat, lng: enriched.currentLng }]
            : []),
          { lat: enriched.deliveryLat, lng: enriched.deliveryLng },
        ];

  return { trip: enriched, routeCoords };
}

export async function loadShipmentTrackingInitialServer(): Promise<{
  trips: TripDto[];
  vehicleLocations: VehicleLocationPoint[];
}> {
  const ctx = await getAuthenticatedBffContext();
  if (!ctx) return { trips: [], vehicleLocations: [] };

  const adapter = getRestAdapter();
  const [tripsRes, locRes] = await Promise.all([
    loadTripsWithLabelsServer({ ongoingOnly: true, limit: 50 }),
    adapter.request<undefined, VehicleLocationPoint[]>("GET", "vehicle/vehicle-locations", {
      ctx: { accessToken: ctx.accessToken },
    }),
  ]);

  return {
    trips: tripsRes.trips,
    vehicleLocations:
      locRes.success && locRes.data
        ? unwrapList<unknown>(locRes.data, ["items", "locations", "data"]).map(
            normalizeVehicleLocation
          )
        : [],
  };
}
