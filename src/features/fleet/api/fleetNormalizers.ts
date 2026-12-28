import type {
  TripDto,
  VehicleCategory,
  VehicleDto,
  VehicleLocationPoint,
  VehicleShiftRequestDto,
  VehicleType,
  VirtualCheckpointDto,
} from "@/core/contracts/domain";

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
}

function asStr(v: unknown): string {
  return typeof v === "string" ? v.trim() : v === null || v === undefined ? "" : String(v);
}

function asOptionalStr(v: unknown): string | undefined {
  const s = asStr(v);
  return s ? s : undefined;
}

function asNum(v: unknown, fallback = 0): number {
  if (v === null || v === undefined || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeActiveStatus(rawStatus: unknown, isActive: unknown): "ACTIVE" | "INACTIVE" {
  const s = asStr(rawStatus).toUpperCase();
  if (s === "INACTIVE" || s === "DISABLED") return "INACTIVE";
  if (s === "ACTIVE") return "ACTIVE";
  if (typeof isActive === "boolean") return isActive ? "ACTIVE" : "INACTIVE";
  return "ACTIVE";
}

export interface NormalizedVehicle extends VehicleDto {
  sthaniyaName?: string;
}

export interface NormalizedVehicleType extends VehicleType {
  tireCount?: number;
}

export interface NormalizedTrip extends TripDto {
  createdByName?: string;
}

export interface NormalizedShiftRequest extends VehicleShiftRequestDto {
  vehicleOwnerName?: string;
}

export interface NormalizedCheckpoint extends VirtualCheckpointDto {
  address?: string;
}

export function normalizeVehicleCategory(raw: unknown): VehicleCategory {
  const o = asRecord(raw);
  return {
    vehicleCategoryId: asNum(o.vehicleCategoryId ?? o.vehicle_category_id ?? o.id),
    name: asStr(o.name ?? o.categoryName ?? o.category_name),
    description: asOptionalStr(o.description),
    status: normalizeActiveStatus(o.status, o.is_active ?? o.isActive),
    image: asOptionalStr(o.image ?? o.imageUrl ?? o.image_url) ?? null,
    createdAt: asOptionalStr(o.createdAt ?? o.created_at),
  };
}

export function normalizeVehicleType(raw: unknown): NormalizedVehicleType {
  const o = asRecord(raw);
  const cat = asRecord(o.vehicleCategory ?? o.vehicle_category);
  const unitObj = asRecord(o.unit);
  return {
    vehicleTypeId: asNum(o.vehicleTypeId ?? o.vehicle_type_id ?? o.id),
    name: asStr(o.name ?? o.typeName ?? o.type_name),
    vehicleCategoryId: asNum(
      o.vehicleCategoryId ?? o.vehicle_category_id ?? cat.vehicle_category_id ?? cat.vehicleCategoryId
    ),
    categoryName: asOptionalStr(
      o.categoryName ?? o.category_name ?? cat.name ?? cat.category_name
    ),
    capacity:
      o.capacity !== undefined || o.capacity_ton !== undefined || o.capacityTon !== undefined
        ? asNum(o.capacity ?? o.capacity_ton ?? o.capacityTon)
        : undefined,
    unitId:
      o.unitId !== undefined || o.unit_id !== undefined
        ? asNum(o.unitId ?? o.unit_id)
        : undefined,
    unitName: asOptionalStr(
      o.unitName ?? o.unit_name ?? unitObj.name ?? (o.capacity_ton !== undefined ? "Ton" : undefined)
    ),
    axleCount:
      o.axleCount !== undefined || o.axle_count !== undefined
        ? asNum(o.axleCount ?? o.axle_count)
        : undefined,
    tireCount:
      o.tireCount !== undefined || o.no_of_tires !== undefined || o.tire_count !== undefined
        ? asNum(o.tireCount ?? o.no_of_tires ?? o.tire_count)
        : undefined,
    lengthFt:
      o.lengthFt !== undefined || o.length_ft !== undefined || o.length !== undefined
        ? asNum(o.lengthFt ?? o.length_ft ?? o.length)
        : undefined,
    widthFt:
      o.widthFt !== undefined || o.width_ft !== undefined || o.width !== undefined || o.breadth !== undefined
        ? asNum(o.widthFt ?? o.width_ft ?? o.width ?? o.breadth)
        : undefined,
    heightFt:
      o.heightFt !== undefined || o.height_ft !== undefined || o.height !== undefined
        ? asNum(o.heightFt ?? o.height_ft ?? o.height)
        : undefined,
    status: normalizeActiveStatus(o.status, o.is_active ?? o.isActive),
  };
}

export function normalizeVehicle(raw: unknown): NormalizedVehicle {
  const o = asRecord(raw);
  const vType = asRecord(o.vehicleType ?? o.vehicle_type);
  const vCat = asRecord(o.vehicleCategory ?? o.vehicle_category);
  const driver = asRecord(o.driver);
  const owner = asRecord(o.vehicleOwner ?? o.vehicle_owner);
  const sthaniya = asRecord(o.sthaniya);
  const plateRaw = asStr((o.plateType ?? o.plate_type) || "PROVINCIAL").toUpperCase();
  const plateType =
    plateRaw === "ZONAL" || plateRaw === "EMBOSSED" ? plateRaw : "PROVINCIAL";
  const approvalRaw = asStr(
    o.approvalStatus ?? o.approval_status ?? (o.is_approved === true ? "APPROVED" : "PENDING")
  ).toUpperCase();
  const validApprovals = new Set([
    "APPROVED",
    "PENDING",
    "REJECTED",
    "DECLINED",
    "EDIT_REQUESTED",
    "TQMS_PENDING",
    "AWAITING_ADMIN",
  ]);
  const approvalStatus = (
    validApprovals.has(approvalRaw) ? approvalRaw : "PENDING"
  ) as VehicleDto["approvalStatus"];

  const driverName =
    asOptionalStr(o.driverName ?? o.driver_name) ??
    ([asStr(driver.firstName ?? driver.first_name), asStr(driver.lastName ?? driver.last_name)]
      .filter(Boolean)
      .join(" ") ||
      undefined);

  const ownerName =
    asOptionalStr(o.vehicleOwnerName ?? o.vehicle_owner_name) ??
    asOptionalStr(owner.companyName ?? owner.company_name) ??
    ([asStr(owner.firstName ?? owner.first_name), asStr(owner.lastName ?? owner.last_name)]
      .filter(Boolean)
      .join(" ") ||
      undefined);

  return {
    vehicleId: asNum(o.vehicleId ?? o.vehicle_id ?? o.id),
    vehicleNumber: asStr(o.vehicleNumber ?? o.vehicle_number),
    plateType,
    plateColor: asOptionalStr(o.plateColor ?? o.plate_color),
    vehicleTypeId: asNum(
      o.vehicleTypeId ?? o.vehicle_type_id ?? vType.vehicle_type_id ?? vType.vehicleTypeId
    ),
    vehicleTypeName: asOptionalStr(
      o.vehicleTypeName ?? o.vehicle_type_name ?? vType.name
    ),
    vehicleCategoryId:
      o.vehicleCategoryId !== undefined || o.vehicle_category_id !== undefined
        ? asNum(o.vehicleCategoryId ?? o.vehicle_category_id)
        : undefined,
    vehicleCategoryName: asOptionalStr(
      o.vehicleCategoryName ?? o.vehicle_category_name ?? vCat.name
    ),
    vehicleOwnerId: asNum(
      o.vehicleOwnerId ?? o.vehicle_owner_id ?? owner.vehicle_owner_id ?? owner.vehicleOwnerId
    ),
    vehicleOwnerName: ownerName,
    driverId:
      o.driverId !== null && o.driverId !== undefined
        ? asNum(o.driverId)
        : o.driver_id !== null && o.driver_id !== undefined
        ? asNum(o.driver_id)
        : null,
    driverName: driverName ?? null,
    capacity: asNum(o.capacity ?? o.capacity_ton ?? vType.capacity_ton ?? 0),
    unitName: asOptionalStr(o.unitName ?? o.unit_name) ?? "Ton",
    status: asStr(o.status ?? o.vehicle_status ?? o.vehicleStatus ?? "PARK").toUpperCase(),
    approvalStatus,
    subscriptionPlanName:
      asOptionalStr(
        o.subscriptionPlanName ?? o.subscription_plan_name ?? o.planName ?? o.plan_name
      ) ?? null,
    subscriptionExpiryDate:
      asOptionalStr(o.subscriptionExpiryDate ?? o.subscription_expiry_date) ?? null,
    blueBookExpiry: asOptionalStr(o.blueBookExpiry ?? o.blue_book_expiry) ?? null,
    insuranceExpiry: asOptionalStr(o.insuranceExpiry ?? o.insurance_expiry) ?? null,
    routePermitExpiry: asOptionalStr(o.routePermitExpiry ?? o.route_permit_expiry) ?? null,
    fitnessExpiry: asOptionalStr(o.fitnessExpiry ?? o.fitness_expiry) ?? null,
    isContractVehicle: Boolean(o.isContractVehicle ?? o.is_contract_vehicle ?? false),
    sthaniyaName: asOptionalStr(
      o.sthaniyaName ?? o.sthaniya_name ?? sthaniya.name ?? (typeof o.sthaniya === "string" ? o.sthaniya : undefined)
    ),
    documents: Array.isArray(o.documents)
      ? (o.documents as VehicleDto["documents"])
      : undefined,
    createdAt: asStr(o.createdAt ?? o.created_at),
  };
}

export function normalizeTrip(raw: unknown): NormalizedTrip {
  const o = asRecord(raw);
  const veh = asRecord(o.vehicle);
  const drv = asRecord(o.driver);
  const statusRaw = asStr(o.status ?? o.trip_status ?? o.tripStatus ?? "created").toLowerCase();
  const validStatuses = new Set([
    "created",
    "journey_started",
    "en_route",
    "on_hold",
    "resume_journey",
    "completed",
    "cancelled",
  ]);
  const status = (validStatuses.has(statusRaw) ? statusRaw : "created") as TripDto["status"];

  return {
    tripId: asNum(o.tripId ?? o.trip_id ?? o.id),
    tripCode: asStr(
      o.tripCode ?? o.trip_code ?? o.tripNumber ?? o.trip_number ?? `TRP-${asNum(o.tripId ?? o.trip_id)}`
    ),
    orderId:
      o.orderId !== undefined && o.orderId !== null
        ? asNum(o.orderId)
        : o.order_id !== undefined && o.order_id !== null
        ? asNum(o.order_id)
        : null,
    orderCode:
      asOptionalStr(o.orderCode ?? o.order_code ?? o.orderNumber ?? o.order_number) ?? null,
    vehicleId: asNum(o.vehicleId ?? o.vehicle_id ?? veh.vehicle_id ?? veh.vehicleId),
    vehicleNumber: asStr(
      o.vehicleNumber ?? o.vehicle_number ?? veh.vehicle_number ?? veh.vehicleNumber
    ),
    vehicleTypeName: asOptionalStr(o.vehicleTypeName ?? o.vehicle_type_name),
    driverId: asNum(o.driverId ?? o.driver_id ?? drv.driver_id ?? drv.driverId),
    driverName: asStr(o.driverName ?? o.driver_name ?? drv.fullName ?? drv.full_name) || "—",
    driverContact: asOptionalStr(o.driverContact ?? o.driver_contact),
    shipperName: asOptionalStr(o.shipperName ?? o.shipper_name),
    vehicleOwnerName: asOptionalStr(o.vehicleOwnerName ?? o.vehicle_owner_name),
    pickupLocation: asStr(o.pickupLocation ?? o.pickup_location ?? o.from) || "—",
    pickupLabel: asOptionalStr(o.pickupLabel ?? o.pickup_label),
    pickupLat: asNum(o.pickupLat ?? o.pickup_lat, 27.7172),
    pickupLng: asNum(o.pickupLng ?? o.pickup_lng, 85.324),
    deliveryLocation: asStr(o.deliveryLocation ?? o.delivery_location ?? o.to) || "—",
    deliveryLabel: asOptionalStr(o.deliveryLabel ?? o.delivery_label),
    deliveryLat: asNum(o.deliveryLat ?? o.delivery_lat, 27.671),
    deliveryLng: asNum(o.deliveryLng ?? o.delivery_lng, 85.4298),
    status,
    scheduledDate: asOptionalStr(o.scheduledDate ?? o.scheduled_date),
    startedAt: asOptionalStr(o.startedAt ?? o.started_at) ?? null,
    completedAt: asOptionalStr(o.completedAt ?? o.completed_at) ?? null,
    estimatedDistanceKm:
      o.estimatedDistanceKm !== undefined || o.estimated_distance_km !== undefined
        ? asNum(o.estimatedDistanceKm ?? o.estimated_distance_km)
        : undefined,
    currentLat:
      o.currentLat !== undefined || o.current_lat !== undefined
        ? asNum(o.currentLat ?? o.current_lat)
        : undefined,
    currentLng:
      o.currentLng !== undefined || o.current_lng !== undefined
        ? asNum(o.currentLng ?? o.current_lng)
        : undefined,
    createdByName: asOptionalStr(o.createdBy ?? o.created_by ?? o.createdByName ?? o.created_by_name),
    createdAt: asStr(o.createdAt ?? o.created_at),
  };
}

export function normalizeShiftRequest(raw: unknown): NormalizedShiftRequest {
  const o = asRecord(raw);
  const statusRaw = asStr(o.status ?? "PENDING").toUpperCase();
  const status: VehicleShiftRequestDto["status"] =
    statusRaw === "APPROVED" || statusRaw === "REJECTED" ? statusRaw : "PENDING";
  return {
    shiftRequestId: asNum(
      o.shiftRequestId ?? o.shift_request_id ?? o.vehicleChangeRequestId ?? o.vehicle_change_request_id ?? o.id
    ),
    tripId: asNum(o.tripId ?? o.trip_id),
    tripCode: asStr(o.tripCode ?? o.trip_code ?? `TRP-${asNum(o.tripId ?? o.trip_id)}`),
    currentVehicleNumber: asStr(o.currentVehicleNumber ?? o.current_vehicle_number),
    requestedVehicleNumber: asStr(o.requestedVehicleNumber ?? o.requested_vehicle_number),
    reason: asStr(o.reason),
    status,
    requestedBy: asStr(o.requestedBy ?? o.requested_by ?? o.vehicleOwnerName ?? o.vehicle_owner_name) || "—",
    vehicleOwnerName: asOptionalStr(
      o.vehicleOwnerName ?? o.vehicle_owner_name ?? o.requestedBy ?? o.requested_by
    ),
    createdAt: asStr(o.createdAt ?? o.created_at),
  };
}

export function normalizeCheckpoint(raw: unknown): NormalizedCheckpoint {
  const o = asRecord(raw);
  return {
    checkpointId: asNum(
      o.checkpointId ?? o.checkpoint_id ?? o.virtualCheckpointId ?? o.virtual_checkpoint_id ?? o.id
    ),
    name: asStr(o.name ?? o.checkpointName ?? o.checkpoint_name),
    address: asOptionalStr(o.address ?? o.location),
    latitude: asNum(o.latitude ?? o.lat),
    longitude: asNum(o.longitude ?? o.lng ?? o.lon),
    radiusMeters: asNum(o.radiusMeters ?? o.radius_meters ?? o.radius, 300),
    vehicleOwnerId:
      o.vehicleOwnerId !== undefined || o.vehicle_owner_id !== undefined
        ? asNum(o.vehicleOwnerId ?? o.vehicle_owner_id)
        : undefined,
    status: normalizeActiveStatus(o.status, o.is_active ?? o.isActive),
    createdAt: asStr(o.createdAt ?? o.created_at),
  };
}

export function normalizeVehicleLocation(raw: unknown): VehicleLocationPoint {
  const o = asRecord(raw);
  return {
    vehicleId: asNum(o.vehicleId ?? o.vehicle_id),
    vehicleNumber: asStr(o.vehicleNumber ?? o.vehicle_number),
    vehicleTypeName: asOptionalStr(o.vehicleTypeName ?? o.vehicle_type_name),
    driverId:
      o.driverId !== undefined && o.driverId !== null
        ? asNum(o.driverId)
        : o.driver_id !== undefined && o.driver_id !== null
        ? asNum(o.driver_id)
        : null,
    driverName: asOptionalStr(o.driverName ?? o.driver_name) ?? null,
    driverContact: asOptionalStr(o.driverContact ?? o.driver_contact) ?? null,
    vehicleOwnerName: asOptionalStr(o.vehicleOwnerName ?? o.vehicle_owner_name) ?? null,
    latitude: asNum(o.latitude ?? o.lat),
    longitude: asNum(o.longitude ?? o.lng ?? o.lon),
    speed: asNum(o.speed),
    heading: asNum(o.heading),
    status: asStr(o.status ?? "PARK").toUpperCase(),
    tripId:
      o.tripId !== undefined && o.tripId !== null
        ? asNum(o.tripId)
        : o.trip_id !== undefined && o.trip_id !== null
        ? asNum(o.trip_id)
        : null,
    tripStatus: asOptionalStr(o.tripStatus ?? o.trip_status) ?? null,
    locationReach:
      typeof (o.locationReach ?? o.location_reach) === "boolean"
        ? Boolean(o.locationReach ?? o.location_reach)
        : undefined,
    lastUpdated: asStr(o.lastUpdated ?? o.last_updated ?? o.updated_at ?? new Date().toISOString()),
  };
}
