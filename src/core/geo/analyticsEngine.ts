import type { GeoCoordinate } from "@/core/contracts/domain";
import type {
  CorridorMetric,
  HeatmapPoint,
  LocationAnalyticsSummary,
  MarketplaceLoad,
  MarketplaceTruck,
  RegionalDistributionRow,
} from "./types";

function haversineKm(a: GeoCoordinate, b: GeoCoordinate): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function shortenLabel(raw: string): string {
  const first = raw.split(",")[0]?.trim() || raw.trim();
  return first.length > 24 ? `${first.slice(0, 22)}…` : first || "Unknown";
}

function inferNepalProvince(coord: GeoCoordinate): string {
  if (coord.lng >= 86.7) return "Koshi";
  if (coord.lat < 27.2 && coord.lng >= 84.5 && coord.lng < 86.7) return "Madhesh";
  if (coord.lng >= 84.3 && coord.lng < 86.7 && coord.lat >= 27.2) return "Bagmati";
  if (coord.lng >= 83.4 && coord.lng < 84.3 && coord.lat >= 27.9) return "Gandaki";
  if (coord.lng >= 81.2 && coord.lng < 83.7) return "Lumbini";
  if (coord.lng < 81.2 && coord.lat >= 28.4) return "Sudurpashchim";
  return "Karnali";
}

export function computeLocationAnalytics(
  loads: MarketplaceLoad[],
  trucks: MarketplaceTruck[]
): LocationAnalyticsSummary {
  const totalShipments = loads.length;
  const totalVehicles = trucks.length;
  const activeVehicles = trucks.filter((t) => {
    const s = t.status.toUpperCase();
    return s === "EN_ROUTE" || s === "JOURNEY_STARTED" || s === "ACTIVE";
  }).length;

  const vehicleUtilizationPct =
    totalVehicles > 0 ? Math.round((activeVehicles / totalVehicles) * 100) : 0;

  const shipmentHeatMap = new Map<string, HeatmapPoint>();
  const corridorMap = new Map<
    string,
    {
      origin: string;
      destination: string;
      count: number;
      totalDistKm: number;
      totalOffer: number;
      delayedCount: number;
    }
  >();
  const regionMap = new Map<string, { shipments: number; vehicles: number }>();

  for (const load of loads) {
    const pKey = `${load.pickup.lat.toFixed(1)},${load.pickup.lng.toFixed(1)}`;
    const prevHeat = shipmentHeatMap.get(pKey);
    if (prevHeat) {
      prevHeat.weight += 1;
    } else {
      shipmentHeatMap.set(pKey, {
        lat: load.pickup.lat,
        lng: load.pickup.lng,
        weight: 1,
        label: shortenLabel(load.pickupLabel),
        kind: "shipment",
      });
    }

    const origin = shortenLabel(load.pickupLabel);
    const destination = shortenLabel(load.deliveryLabel);
    const cKey = `${origin}→${destination}`;
    const distKm = Math.max(1, haversineKm(load.pickup, load.delivery) * 1.25);
    const isDelayed = load.status.toUpperCase().includes("EXPIRED") || load.status.toUpperCase().includes("DELAY");
    const cPrev = corridorMap.get(cKey);
    if (cPrev) {
      cPrev.count += 1;
      cPrev.totalDistKm += distKm;
      cPrev.totalOffer += load.offerPriceNpr || 0;
      cPrev.delayedCount += isDelayed ? 1 : 0;
    } else {
      corridorMap.set(cKey, {
        origin,
        destination,
        count: 1,
        totalDistKm: distKm,
        totalOffer: load.offerPriceNpr || 0,
        delayedCount: isDelayed ? 1 : 0,
      });
    }

    const region = inferNepalProvince(load.pickup);
    const rPrev = regionMap.get(region) ?? { shipments: 0, vehicles: 0 };
    rPrev.shipments += 1;
    regionMap.set(region, rPrev);
  }

  const vehicleHeatMap = new Map<string, HeatmapPoint>();
  for (const truck of trucks) {
    const vKey = `${truck.lat.toFixed(1)},${truck.lng.toFixed(1)}`;
    const prevHeat = vehicleHeatMap.get(vKey);
    if (prevHeat) {
      prevHeat.weight += 1;
    } else {
      vehicleHeatMap.set(vKey, {
        lat: truck.lat,
        lng: truck.lng,
        weight: 1,
        label: truck.vehicleNumber,
        kind: "vehicle",
      });
    }

    const region = inferNepalProvince({ lat: truck.lat, lng: truck.lng });
    const rPrev = regionMap.get(region) ?? { shipments: 0, vehicles: 0 };
    rPrev.vehicles += 1;
    regionMap.set(region, rPrev);
  }

  const topCorridors: CorridorMetric[] = Array.from(corridorMap.entries())
    .map(([corridorKey, agg]) => {
      const avgDistanceKm = Number((agg.totalDistKm / agg.count).toFixed(1));
      const avgTravelHours = Number((avgDistanceKm / 38).toFixed(1));
      return {
        corridorKey,
        origin: agg.origin,
        destination: agg.destination,
        shipmentCount: agg.count,
        avgDistanceKm,
        avgTravelHours,
        delayRatePct: Math.round((agg.delayedCount / agg.count) * 100),
        avgOfferNpr: Math.round(agg.totalOffer / agg.count),
      };
    })
    .sort((a, b) => b.shipmentCount - a.shipmentCount)
    .slice(0, 8);

  // Estimate empty-running share inversely from corridor balance & fleet utilization
  const balancedBonus = topCorridors.length > 1 ? 8 : 0;
  const estimatedEmptyRunningPct =
    totalVehicles === 0
      ? 0
      : Math.max(8, Math.min(62, Math.round(54 - vehicleUtilizationPct * 0.35 - balancedBonus)));

  const regionalDistribution: RegionalDistributionRow[] = Array.from(regionMap.entries())
    .map(([region, stats]) => ({
      region,
      shipments: stats.shipments,
      vehicles: stats.vehicles,
      sharePct:
        totalShipments > 0 ? Math.round((stats.shipments / totalShipments) * 100) : 0,
    }))
    .sort((a, b) => b.shipments + b.vehicles - (a.shipments + a.vehicles));

  return {
    totalShipments,
    totalVehicles,
    activeVehicles,
    vehicleUtilizationPct,
    estimatedEmptyRunningPct,
    shipmentHeatPoints: Array.from(shipmentHeatMap.values()),
    vehicleHeatPoints: Array.from(vehicleHeatMap.values()),
    topCorridors,
    regionalDistribution,
  };
}
