import type {
  GeoCoordinate,
  ReverseGeocodeRequestItem,
  ReverseGeocodeResultItem,
} from "@/core/contracts/domain";

export type MapLayerId = "osm" | "satellite" | "terrain";

export interface MapBounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

export type SavedPlaceKind = "warehouse" | "factory" | "depot" | "home" | "custom";

export interface SavedPlaceItem {
  id: string;
  label: string;
  kind: SavedPlaceKind;
  lat: number;
  lng: number;
  address?: string;
  savedAt: string;
}

export interface SearchAddressDetails {
  province?: string;
  district?: string;
  municipality?: string;
  ward?: string;
  road?: string;
  landmark?: string;
}

export interface OsmSearchPlace {
  placeId: string;
  label: string;
  displayName: string;
  lat: number;
  lng: number;
  type?: string;
  lang?: "en" | "ne";
  addressDetails?: SearchAddressDetails;
}

export interface RouteVehicleProfile {
  category?: string;
  weightTons?: number;
  heightMeters?: number;
  widthMeters?: number;
  axleCount?: number;
  fuelKmPerLitre?: number;
  dieselPriceNpr?: number;
}

export interface RouteInstruction {
  index: number;
  text: string;
  distanceMeters: number;
  durationSeconds: number;
  maneuverType?: string;
  modifier?: string;
  roadName?: string;
  location?: GeoCoordinate;
}

export interface FuelEstimate {
  litres: number;
  costNpr: number;
  kmPerLitre: number;
  dieselPriceNpr: number;
}

export interface TruckRouteAdvisory {
  verifiedForHeavyTrucks: false;
  warnings: string[];
}

export interface RouteOption {
  id: string;
  label: string;
  geometry: GeoCoordinate[];
  distanceMeters: number;
  distanceKm: number;
  durationSeconds: number;
  durationText: string;
  fuelEstimate: FuelEstimate;
  instructions: RouteInstruction[];
}

export interface RoadRouteResult {
  geometry: GeoCoordinate[];
  distanceMeters: number;
  distanceKm: number;
  durationSeconds: number;
  durationText: string;
  source: "osrm" | "fallback";
  alternatives: RouteOption[];
  instructions: RouteInstruction[];
  fuelEstimate: FuelEstimate;
  truckAdvisory: TruckRouteAdvisory;
}

export interface RouteRequestOptions {
  alternatives?: boolean;
  steps?: boolean;
  vehicleProfile?: RouteVehicleProfile;
}

export interface DistanceMatrixResult {
  origins: GeoCoordinate[];
  destinations: GeoCoordinate[];
  distancesMeters: Array<Array<number | null>>;
  durationsSeconds: Array<Array<number | null>>;
  source: "osrm" | "fallback";
}

export type LogisticsPoiCategory =
  | "fuel"
  | "parking"
  | "workshop"
  | "weighbridge"
  | "rest_area"
  | "restaurant"
  | "lodging"
  | "warehouse"
  | "loading";

export interface LogisticsPoiItem {
  id: string;
  category: LogisticsPoiCategory;
  name: string;
  lat: number;
  lng: number;
  distanceMeters: number;
  address?: string;
  phone?: string;
  openingHours?: string;
  source: "overpass" | "curated";
}

export type RoadAdvisoryType =
  | "traffic"
  | "closure"
  | "condition"
  | "landslide_flood"
  | "bridge_weight"
  | "height_width"
  | "axle_load"
  | "construction"
  | "seasonal"
  | "dangerous";

export interface RoadIntelAdvisory {
  id: string;
  type: RoadAdvisoryType;
  severity: "LOW" | "MEDIUM" | "HIGH";
  corridor: string;
  title: string;
  description: string;
  sourceLabel: string;
  verified: boolean;
  lat: number;
  lng: number;
  maxWeightTons?: number;
  maxHeightMeters?: number;
}

export interface RoadWeatherPoint {
  lat: number;
  lng: number;
  label: string;
  temperatureC: number | null;
  precipitationMm: number | null;
  windKmh: number | null;
  condition: string;
  source: "open-meteo" | "fallback";
}

export interface RoadIntelResult {
  weather: RoadWeatherPoint[];
  advisories: RoadIntelAdvisory[];
  source: "live" | "fallback";
  disclaimer: string;
}

export type TrackingHealthStatus = "ONLINE" | "STALE" | "OFFLINE" | "UNAVAILABLE";

export interface GpsSpoofingSignal {
  code: "IMPOSSIBLE_SPEED" | "ACCURACY_ANOMALY" | "FUTURE_TIMESTAMP" | "TELEPORT_JUMP";
  severity: "LOW" | "MEDIUM" | "HIGH";
  message: string;
}

export interface GeofenceZone {
  id: string;
  kind: "PICKUP" | "DELIVERY" | "CHECKPOINT";
  name: string;
  lat: number;
  lng: number;
  radiusMeters: number;
}

export interface GeofenceEvent {
  id: string;
  vehicleId: number;
  vehicleNumber: string;
  zoneId: string;
  zoneKind: GeofenceZone["kind"];
  zoneName: string;
  eventType: "ARRIVAL" | "DEPARTURE" | "ROUTE_DEVIATION" | "PROLONGED_STOP";
  distanceMeters: number;
  timestamp: string;
  message: string;
}

export interface TelemetryAssessment {
  vehicleId: number;
  vehicleNumber: string;
  healthStatus: TrackingHealthStatus;
  ageSeconds: number | null;
  accuracyMeters: number | null;
  speedKmh: number;
  spoofingSignals: GpsSpoofingSignal[];
  insideZones: string[];
  routeDeviationMeters: number | null;
  isDeviated: boolean;
  prolongedStopMinutes: number | null;
  etaText: string | null;
}

export interface MarketplaceLoad {
  id: number;
  code: string;
  pickup: GeoCoordinate;
  pickupLabel: string;
  delivery: GeoCoordinate;
  deliveryLabel: string;
  weightTons: number;
  vehicleTypeName: string;
  cargoType: string;
  offerPriceNpr: number;
  status: string;
  pickupDate?: string;
}

export interface MarketplaceTruck {
  vehicleId: number;
  vehicleNumber: string;
  driverName?: string;
  lat: number;
  lng: number;
  capacityTons: number;
  vehicleTypeName: string;
  status: string;
  heading?: number;
  speedKmh?: number;
  lastUpdated?: string;
}

export interface BackhaulMatchResult {
  load: MarketplaceLoad;
  matchScore: number;
  pickupToOriginKm: number;
  deliveryToDropKm: number;
  corridorDistanceKm: number;
  detourKm: number;
  capacityFit: boolean;
  categoryMatch: boolean;
  isReturnLoad: boolean;
  reason: string;
}

export interface HeatmapPoint {
  lat: number;
  lng: number;
  weight: number;
  label?: string;
  kind?: "shipment" | "vehicle";
}

export interface CorridorMetric {
  corridorKey: string;
  origin: string;
  destination: string;
  shipmentCount: number;
  avgDistanceKm: number;
  avgTravelHours: number;
  delayRatePct: number;
  avgOfferNpr: number;
}

export interface RegionalDistributionRow {
  region: string;
  shipments: number;
  vehicles: number;
  sharePct: number;
}

export interface LocationAnalyticsSummary {
  totalShipments: number;
  totalVehicles: number;
  activeVehicles: number;
  vehicleUtilizationPct: number;
  estimatedEmptyRunningPct: number;
  shipmentHeatPoints: HeatmapPoint[];
  vehicleHeatPoints: HeatmapPoint[];
  topCorridors: CorridorMetric[];
  regionalDistribution: RegionalDistributionRow[];
}

export interface SearchPlaceOptions {
  limit?: number;
  lang?: "en" | "ne";
  adminLevel?: "province" | "district" | "municipality" | "ward" | "all";
}

export interface GeocodingProvider {
  reverseBatch(coords: ReverseGeocodeRequestItem[]): Promise<ReverseGeocodeResultItem[]>;
  search(query: string, options?: SearchPlaceOptions): Promise<OsmSearchPlace[]>;
}

export interface RoutingProvider {
  route(waypoints: GeoCoordinate[], options?: RouteRequestOptions): Promise<RoadRouteResult>;
  matrix(origins: GeoCoordinate[], destinations: GeoCoordinate[]): Promise<DistanceMatrixResult>;
}

export interface PoiProvider {
  searchNearby(params: {
    lat: number;
    lng: number;
    radiusMeters: number;
    categories?: LogisticsPoiCategory[];
    limit?: number;
  }): Promise<LogisticsPoiItem[]>;
}

export interface RoadIntelProvider {
  inspectRoute(
    waypoints: GeoCoordinate[],
    vehicleWeightTons?: number
  ): Promise<RoadIntelResult>;
}

export interface GeoProviders {
  geocoding: GeocodingProvider;
  routing: RoutingProvider;
  pois: PoiProvider;
  roadIntel: RoadIntelProvider;
}
