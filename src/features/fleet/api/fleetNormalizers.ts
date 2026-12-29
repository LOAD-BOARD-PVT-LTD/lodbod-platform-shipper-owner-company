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

export interface VehicleOwnerEntry {
  vehicleOwnerId?: number;
  userId?: number;
  ownerName?: string;
  contactNumber?: string;
  address?: string | null;
  ownerType?: string;
  subType?: string;
  isMainPaperOwner?: boolean;
  isDriver?: boolean;
  vehicleApproval?: string;
  editRequestedNumber?: string;
  rejectionReason?: string;
  requestDate?: string;
}

export interface NormalizedVehicle extends VehicleDto {
  sthaniyaName?: string;
  sthaniyaList?: string[];
  gpsId?: string | null;
  registrationDate?: string | null;
  engineNumber?: string | null;
  chassisNumber?: string | null;
  companyName?: string | null;
  modelNo?: string | null;
  tareWeight?: number | null;
  tireCount?: number | null;
  plateColorId?: number | null;
  tqmsId?: string | number | null;
  linkedWithSthaniya?: boolean;
  sthaniyaIds?: number[];
  vehicleOwnerEntries?: VehicleOwnerEntry[];
  pendingTransactionId?: string | null;
  rawDocuments?: Record<string, unknown>;
  adminApproval?: boolean;
}

export interface NormalizedVehicleType extends VehicleType {
  tireCount?: number;
  dimensionUnitId?: number;
  dimensionUnitName?: string;
}

export interface NormalizedTrip extends TripDto {
  createdByName?: string;
  transportCompany?: string;
  material?: string;
  queueDate?: string;
  entryDate?: string;
  vehicleShift?: Array<{ vehicleId?: number; vehicleNumber?: string; reason?: string }>;
  rawTripDocuments?: Array<Record<string, unknown>>;
}

export interface NormalizedShiftRequest extends VehicleShiftRequestDto {
  vehicleOwnerName?: string;
  previousVehicle?: Record<string, unknown>;
  requestedVehicleDetail?: Record<string, unknown> | null;
}

export interface NormalizedCheckpoint extends VirtualCheckpointDto {
  address?: string;
}

export interface TqmsUserRow {
  id: number;
  userId?: number;
  tqmsId?: string | number;
  vehicleNumber: string;
  name: string;
  contactNumber: string;
  ownerType: string;
  status: string;
  email?: string;
  address?: string;
  createdAt?: string;
  raw?: Record<string, unknown>;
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
  const capUnit = asRecord(o.vehicleCapacityUnit ?? o.vehicle_capacity_unit ?? o.unit);
  const dimUnit = asRecord(o.dimensionUnit ?? o.dimension_unit);
  return {
    vehicleTypeId: asNum(o.vehicleTypeId ?? o.vehicle_type_id ?? o.id),
    name: asStr(o.name ?? o.typeName ?? o.type_name),
    vehicleCategoryId: asNum(
      o.vehicleCategoryId ??
        o.vehicle_category_id ??
        (typeof o.vehicleCategory === "number" ? o.vehicleCategory : undefined) ??
        cat.vehicle_category_id ??
        cat.vehicleCategoryId
    ),
    categoryName: asOptionalStr(
      o.categoryName ?? o.category_name ?? cat.name ?? cat.categoryName ?? cat.category_name
    ),
    capacity:
      o.capacity !== undefined ||
      o.vehicleCapacityValue !== undefined ||
      o.capacity_ton !== undefined ||
      o.capacityTon !== undefined
        ? asNum(o.capacity ?? o.vehicleCapacityValue ?? o.capacity_ton ?? o.capacityTon)
        : undefined,
    unitId:
      o.unitId !== undefined ||
      o.unit_id !== undefined ||
      capUnit.unitId !== undefined ||
      capUnit.unit_id !== undefined
        ? asNum(o.unitId ?? o.unit_id ?? capUnit.unitId ?? capUnit.unit_id)
        : undefined,
    unitName: asOptionalStr(
      o.unitName ??
        o.unit_name ??
        capUnit.unitName ??
        capUnit.name ??
        (o.capacity_ton !== undefined ? "Ton" : undefined)
    ),
    dimensionUnitId:
      o.dimensionUnitId !== undefined || dimUnit.unitId !== undefined
        ? asNum(o.dimensionUnitId ?? dimUnit.unitId ?? dimUnit.unit_id)
        : undefined,
    dimensionUnitName: asOptionalStr(
      o.dimensionUnitName ?? dimUnit.unitName ?? dimUnit.name ?? "ft"
    ),
    axleCount:
      o.axleCount !== undefined || o.axle_count !== undefined
        ? asNum(o.axleCount ?? o.axle_count)
        : undefined,
    tireCount:
      o.tireCount !== undefined ||
      o.tiresNumber !== undefined ||
      o.no_of_tires !== undefined ||
      o.tire_count !== undefined
        ? asNum(o.tireCount ?? o.tiresNumber ?? o.no_of_tires ?? o.tire_count)
        : undefined,
    lengthFt:
      o.lengthFt !== undefined || o.length_ft !== undefined || o.length !== undefined
        ? asNum(o.lengthFt ?? o.length_ft ?? o.length)
        : undefined,
    widthFt:
      o.widthFt !== undefined ||
      o.width_ft !== undefined ||
      o.width !== undefined ||
      o.breadth !== undefined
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
  const vCat = asRecord(
    o.vehicleCategory ?? o.vehicle_category ?? vType.vehicleCategory ?? vType.vehicle_category
  );
  const capUnit = asRecord(vType.vehicleCapacityUnit);
  const driver = asRecord(o.driver);
  const planPrice = asRecord(o.planPrice);
  const planObj = asRecord(planPrice.plan);
  const plateColorObj = asRecord(o.plateColor ?? o.plate_color);

  const ownerArrayRaw = Array.isArray(o.vehicleOwner) ? o.vehicleOwner : [];
  const vehicleOwnerEntries: VehicleOwnerEntry[] = ownerArrayRaw.map((entry) => {
    const eo = asRecord(entry);
    return {
      vehicleOwnerId:
        eo.vehicleOwnerId !== undefined ? asNum(eo.vehicleOwnerId) : undefined,
      userId: eo.userId !== undefined ? asNum(eo.userId) : undefined,
      ownerName: asOptionalStr(eo.ownerName ?? eo.fullName),
      contactNumber: asOptionalStr(eo.contactNumber),
      address: asOptionalStr(eo.address) ?? null,
      ownerType: asOptionalStr(eo.ownerType),
      subType: asOptionalStr(eo.subType),
      isMainPaperOwner: Boolean(eo.isMainPaperOwner),
      isDriver: Boolean(eo.isDriver),
      vehicleApproval: asOptionalStr(eo.vehicleApproval),
      editRequestedNumber: asOptionalStr(eo.editRequestedNumber),
      rejectionReason: asOptionalStr(eo.rejectionReason),
      requestDate: asOptionalStr(eo.requestDate),
    };
  });

  const primaryOwnerEntry =
    vehicleOwnerEntries.find((e) => e.isMainPaperOwner) ??
    vehicleOwnerEntries.find((e) => e.ownerType === "BENEFICIARY") ??
    vehicleOwnerEntries[0];

  const ownerObj = asRecord(
    !Array.isArray(o.vehicleOwner) ? o.vehicleOwner ?? o.vehicle_owner : undefined
  );

  const sthaniyaObj = asRecord(o.sthaniya);
  const sthaniyaList = Array.isArray(o.sthaniyaList)
    ? o.sthaniyaList.map((s) => asStr(s)).filter(Boolean)
    : Array.isArray(o.sthaniya)
    ? o.sthaniya
        .map((s) =>
          typeof s === "string" ? s : asStr(asRecord(s).sthaniyaSanghName ?? asRecord(s).name)
        )
        .filter(Boolean)
    : [];

  const sthaniyaIds = Array.isArray(o.sthaniya)
    ? o.sthaniya
        .map((s) => (typeof s === "number" ? s : asNum(asRecord(s).sthaniyaSanghId ?? asRecord(s).id)))
        .filter((n) => n > 0)
    : [];

  const plateRaw = asStr((o.plateType ?? o.plate_type) || "PROVINCIAL").toUpperCase();
  const plateType =
    plateRaw === "ZONAL" || plateRaw === "EMBOSSED" ? plateRaw : "PROVINCIAL";

  const entryApproval = primaryOwnerEntry?.vehicleApproval?.toLowerCase();
  const rawApproval = asStr(
    o.approvalStatus ??
      o.approval_status ??
      (entryApproval === "accepted" || entryApproval === "approved"
        ? "APPROVED"
        : entryApproval === "rejected"
        ? "REJECTED"
        : entryApproval === "declined"
        ? "DECLINED"
        : entryApproval === "edit_requested"
        ? "EDIT_REQUESTED"
        : entryApproval === "approval_pending"
        ? "PENDING"
        : o.is_approved === true || o.adminApproval === true
        ? "APPROVED"
        : "PENDING")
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
    validApprovals.has(rawApproval) ? rawApproval : "PENDING"
  ) as VehicleDto["approvalStatus"];

  const isSelfDriver = vehicleOwnerEntries.some((e) => e.isDriver);
  const driverName =
    asOptionalStr(o.driverName ?? o.driver_name) ??
    (isSelfDriver
      ? "Self Driver"
      : [
          asStr(driver.firstName ?? driver.first_name),
          asStr(driver.middleName ?? driver.middle_name),
          asStr(driver.lastName ?? driver.last_name),
        ]
          .filter(Boolean)
          .join(" ") || undefined);

  const ownerName =
    asOptionalStr(o.vehicleOwnerName ?? o.vehicle_owner_name) ??
    primaryOwnerEntry?.ownerName ??
    asOptionalStr(ownerObj.companyName ?? ownerObj.company_name) ??
    ([asStr(ownerObj.firstName ?? ownerObj.first_name), asStr(ownerObj.lastName ?? ownerObj.last_name)]
      .filter(Boolean)
      .join(" ") ||
      undefined);

  const plateColorLabel =
    typeof o.plateColor === "string"
      ? asOptionalStr(o.plateColor)
      : asOptionalStr(plateColorObj.colorName ?? plateColorObj.value ?? o.plate_color);

  const sthaniyaName =
    asOptionalStr(
      o.sthaniyaName ??
        o.sthaniya_name ??
        sthaniyaObj.name ??
        sthaniyaObj.sthaniyaSanghName ??
        (typeof o.sthaniya === "string" ? o.sthaniya : undefined)
    ) ?? (sthaniyaList.length > 0 ? sthaniyaList.join(", ") : undefined);

  const rawDocsObj = o.vehicleDocument
    ? asRecord(o.vehicleDocument)
    : !Array.isArray(o.documents)
    ? asRecord(o.documents)
    : undefined;
  const blueBookDoc = asRecord(rawDocsObj?.blueBookDocument ?? rawDocsObj?.bluebookDocument);
  const insuranceArr = Array.isArray(rawDocsObj?.insurance) ? rawDocsObj.insurance : [];
  const insuranceFirst = asRecord(insuranceArr[0]);
  const insuranceDoc = asRecord(rawDocsObj?.insuranceDocument ?? insuranceFirst);
  const routeArr = Array.isArray(rawDocsObj?.routePermit) ? rawDocsObj.routePermit : [];
  const routeFirst = asRecord(routeArr[0]);
  const routePermitDoc = asRecord(rawDocsObj?.routePermitDocument ?? routeFirst);
  const checkPassDoc = asRecord(rawDocsObj?.checkPassDocument);

  return {
    vehicleId: asNum(o.vehicleId ?? o.vehicle_id ?? o.id),
    vehicleNumber: asStr(o.vehicleNumber ?? o.vehicle_number),
    plateType,
    plateColor: plateColorLabel,
    plateColorId:
      o.plateColorId !== undefined && o.plateColorId !== null
        ? asNum(o.plateColorId)
        : plateColorObj.plateColorId !== undefined
        ? asNum(plateColorObj.plateColorId)
        : plateColorObj.id !== undefined
        ? asNum(plateColorObj.id)
        : typeof o.plateColor === "number"
        ? asNum(o.plateColor)
        : null,
    vehicleTypeId: asNum(
      o.vehicleTypeId ?? o.vehicle_type_id ?? vType.vehicle_type_id ?? vType.vehicleTypeId
    ),
    vehicleTypeName: asOptionalStr(
      o.vehicleTypeName ?? o.vehicle_type_name ?? vType.typeName ?? vType.name
    ),
    vehicleCategoryId:
      o.vehicleCategoryId !== undefined ||
      o.vehicle_category_id !== undefined ||
      vCat.vehicleCategoryId !== undefined
        ? asNum(
            o.vehicleCategoryId ??
              o.vehicle_category_id ??
              vCat.vehicleCategoryId ??
              vCat.vehicle_category_id
          )
        : undefined,
    vehicleCategoryName: asOptionalStr(
      o.vehicleCategoryName ?? o.vehicle_category_name ?? vCat.categoryName ?? vCat.name
    ),
    vehicleOwnerId: asNum(
      o.vehicleOwnerId ??
        o.vehicle_owner_id ??
        primaryOwnerEntry?.vehicleOwnerId ??
        ownerObj.vehicle_owner_id ??
        ownerObj.vehicleOwnerId
    ),
    vehicleOwnerName: ownerName,
    driverId:
      o.driverId !== null && o.driverId !== undefined
        ? asNum(o.driverId)
        : o.driver_id !== null && o.driver_id !== undefined
        ? asNum(o.driver_id)
        : driver.driverId !== undefined
        ? asNum(driver.driverId)
        : null,
    driverName: driverName ?? null,
    capacity: asNum(
      o.capacity ?? o.capacity_ton ?? vType.vehicleCapacityValue ?? vType.capacity_ton ?? 0
    ),
    unitName:
      asOptionalStr(o.unitName ?? o.unit_name ?? capUnit.unitName) ?? "Ton",
    tireCount:
      o.tireCount !== undefined || vType.tiresNumber !== undefined
        ? asNum(o.tireCount ?? vType.tiresNumber)
        : null,
    status: asStr(o.status ?? o.vehicle_status ?? o.vehicleStatus ?? "PARK").toUpperCase(),
    approvalStatus,
    subscriptionPlanName:
      asOptionalStr(
        o.subscriptionPlanName ??
          o.subscription_plan_name ??
          o.planName ??
          o.plan_name ??
          planObj.planName
      ) ?? null,
    subscriptionExpiryDate:
      asOptionalStr(
        o.subscriptionExpiryDate ?? o.subscription_expiry_date ?? o.subscriptionEnd
      ) ?? null,
    blueBookExpiry:
      asOptionalStr(
        o.blueBookExpiry ??
          o.blue_book_expiry ??
          rawDocsObj?.bluebookExpiryDate ??
          blueBookDoc.expiryDate
      ) ?? null,
    insuranceExpiry:
      asOptionalStr(
        o.insuranceExpiry ?? o.insurance_expiry ?? insuranceDoc.expiryDate
      ) ?? null,
    routePermitExpiry:
      asOptionalStr(
        o.routePermitExpiry ?? o.route_permit_expiry ?? routePermitDoc.expiryDate
      ) ?? null,
    fitnessExpiry:
      asOptionalStr(
        o.fitnessExpiry ??
          o.fitness_expiry ??
          o.checkPassExpiry ??
          rawDocsObj?.checkPassExpiryDate ??
          checkPassDoc.expiryDate
      ) ?? null,
    isContractVehicle: Boolean(
      o.isContractVehicle ?? o.is_contract_vehicle ?? o.contractVehicle ?? false
    ),
    sthaniyaName,
    sthaniyaList,
    sthaniyaIds,
    linkedWithSthaniya: Boolean(o.linkedWithSthaniya ?? sthaniyaList.length > 0),
    gpsId:
      asOptionalStr(
        o.gpsId ?? o.gps_id ?? o.gpsDeviceId ?? o.deviceId ?? asRecord(o.device).imei
      ) ?? null,
    registrationDate: asOptionalStr(o.registrationDate ?? o.registration_date) ?? null,
    engineNumber: asOptionalStr(o.engineNumber ?? o.engine_number) ?? null,
    chassisNumber: asOptionalStr(o.chassisNumber ?? o.chassis_number ?? o.chasisNumber) ?? null,
    companyName: asOptionalStr(o.companyName ?? o.company_name) ?? null,
    modelNo: asOptionalStr(o.modelNo ?? o.modelNumber ?? o.model_no) ?? null,
    tareWeight:
      o.tareWeight !== undefined && o.tareWeight !== null ? asNum(o.tareWeight) : null,
    tqmsId: (o.tqmsId ?? o.tqmsid ?? o.tqms_id ?? null) as string | number | null,
    pendingTransactionId: asOptionalStr(o.pendingTransactionId) ?? null,
    vehicleOwnerEntries,
    adminApproval:
      typeof o.adminApproval === "boolean" ? o.adminApproval : undefined,
    documents: Array.isArray(o.documents)
      ? (o.documents as VehicleDto["documents"])
      : undefined,
    rawDocuments: rawDocsObj,
    createdAt: asStr(o.createdAt ?? o.created_at),
  };
}

export function normalizeTrip(raw: unknown): NormalizedTrip {
  const o = asRecord(raw);
  const nestedTrip = asRecord(o.trip);
  const src = Object.keys(nestedTrip).length > 0 && o.tripId === undefined ? { ...nestedTrip, vehicleNumber: o.vehicleNumber ?? nestedTrip.vehicleNumber } : o;

  const veh = asRecord(src.vehicle);
  const drv = asRecord(src.driver);
  const vType = asRecord(veh.vehicleType);

  let locFrom = asRecord(src.locationFrom ?? src.location_from);
  if (typeof src.locationFrom === "string") {
    try {
      locFrom = asRecord(JSON.parse(src.locationFrom));
    } catch {
      locFrom = { location: src.locationFrom };
    }
  }

  let locTo = asRecord(src.locationTo ?? src.location_to);
  if (typeof src.locationTo === "string") {
    try {
      locTo = asRecord(JSON.parse(src.locationTo));
    } catch {
      locTo = { location: src.locationTo };
    }
  }

  const statusRaw = asStr(
    src.status ?? src.trip_status ?? src.tripStatus ?? "created"
  ).toLowerCase();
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

  const tripId = asNum(src.tripId ?? src.trip_id ?? src.id);

  return {
    tripId,
    tripCode: asStr(
      src.tripCode ??
        src.trip_code ??
        src.tripNumber ??
        src.trip_number ??
        `TRP-${tripId}`
    ),
    orderId:
      src.orderId !== undefined && src.orderId !== null
        ? asNum(src.orderId)
        : src.order_id !== undefined && src.order_id !== null
        ? asNum(src.order_id)
        : src.bidRequestId !== undefined && src.bidRequestId !== null
        ? asNum(src.bidRequestId)
        : null,
    orderCode:
      asOptionalStr(src.orderCode ?? src.order_code ?? src.orderNumber ?? src.order_number) ??
      null,
    vehicleId: asNum(src.vehicleId ?? src.vehicle_id ?? veh.vehicle_id ?? veh.vehicleId),
    vehicleNumber: asStr(
      src.vehicleNumber ?? src.vehicle_number ?? veh.vehicle_number ?? veh.vehicleNumber
    ),
    vehicleTypeName: asOptionalStr(
      src.vehicleTypeName ?? src.vehicle_type_name ?? vType.typeName ?? vType.name
    ),
    driverId: asNum(src.driverId ?? src.driver_id ?? drv.driver_id ?? drv.driverId),
    driverName:
      asStr(
        src.driverName ??
          src.driver_name ??
          drv.fullName ??
          drv.full_name ??
          [asStr(drv.firstName), asStr(drv.lastName)].filter(Boolean).join(" ")
      ) || "—",
    driverContact: asOptionalStr(src.driverContact ?? src.driver_contact ?? drv.contactNumber),
    shipperName: asOptionalStr(src.shipperName ?? src.shipper_name),
    vehicleOwnerName: asOptionalStr(src.vehicleOwnerName ?? src.vehicle_owner_name),
    pickupLocation:
      asStr(src.pickupLocation ?? src.pickup_location ?? src.from ?? locFrom.location) || "—",
    pickupLabel: asOptionalStr(src.pickupLabel ?? src.pickup_label ?? locFrom.location),
    pickupLat: asNum(src.pickupLat ?? src.pickup_lat ?? locFrom.lat, 27.7172),
    pickupLng: asNum(src.pickupLng ?? src.pickup_lng ?? locFrom.lng, 85.324),
    deliveryLocation:
      asStr(src.deliveryLocation ?? src.delivery_location ?? src.to ?? locTo.location) || "—",
    deliveryLabel: asOptionalStr(src.deliveryLabel ?? src.delivery_label ?? locTo.location),
    deliveryLat: asNum(src.deliveryLat ?? src.delivery_lat ?? locTo.lat, 27.671),
    deliveryLng: asNum(src.deliveryLng ?? src.delivery_lng ?? locTo.lng, 85.4298),
    status,
    scheduledDate: asOptionalStr(
      src.scheduledDate ?? src.scheduled_date ?? src.entryDate ?? src.queueDate
    ),
    entryDate: asOptionalStr(src.entryDate ?? src.scheduledDate),
    queueDate: asOptionalStr(src.queueDate),
    startedAt: asOptionalStr(src.startedAt ?? src.started_at) ?? null,
    completedAt: asOptionalStr(src.completedAt ?? src.completed_at) ?? null,
    estimatedDistanceKm:
      src.estimatedDistanceKm !== undefined || src.estimated_distance_km !== undefined
        ? asNum(src.estimatedDistanceKm ?? src.estimated_distance_km)
        : undefined,
    currentLat:
      src.currentLat !== undefined || src.current_lat !== undefined
        ? asNum(src.currentLat ?? src.current_lat)
        : undefined,
    currentLng:
      src.currentLng !== undefined || src.current_lng !== undefined
        ? asNum(src.currentLng ?? src.current_lng)
        : undefined,
    createdByName: asOptionalStr(
      src.createdBy ??
        src.created_by ??
        src.createdUser ??
        src.createdByName ??
        src.created_by_name
    ),
    transportCompany: asOptionalStr(src.transportCompany ?? src.transport_company),
    material: asOptionalStr(src.material),
    vehicleShift: Array.isArray(src.vehicleShift)
      ? (src.vehicleShift as Array<{ vehicleId?: number; vehicleNumber?: string; reason?: string }>)
      : undefined,
    rawTripDocuments: Array.isArray(src.tripDocument)
      ? (src.tripDocument as Array<Record<string, unknown>>)
      : undefined,
    createdAt: asStr(src.createdAt ?? src.created_at),
  };
}

export function normalizeShiftRequest(raw: unknown): NormalizedShiftRequest {
  const o = asRecord(raw);
  const prevVeh = asRecord(o.previousVehicle);
  const prevOwners = Array.isArray(prevVeh.vehicleOwner) ? prevVeh.vehicleOwner : [];
  const beneficiary = prevOwners
    .map(asRecord)
    .find((own) => asStr(own.ownerType).toUpperCase() === "BENEFICIARY") ?? asRecord(prevOwners[0]);

  const statusRaw = asStr(o.status ?? "PENDING").toUpperCase();
  const status: VehicleShiftRequestDto["status"] =
    statusRaw === "APPROVED" || statusRaw === "ACCEPTED"
      ? "APPROVED"
      : statusRaw === "REJECTED" || statusRaw === "DECLINED"
      ? "REJECTED"
      : "PENDING";

  return {
    shiftRequestId: asNum(
      o.shiftRequestId ??
        o.shift_request_id ??
        o.vehicleChangeRequestId ??
        o.vehicle_change_request_id ??
        o.id
    ),
    tripId: asNum(o.tripId ?? o.trip_id),
    tripCode: asStr(o.tripCode ?? o.trip_code ?? `TRP-${asNum(o.tripId ?? o.trip_id)}`),
    currentVehicleNumber: asStr(
      o.currentVehicleNumber ?? o.current_vehicle_number ?? prevVeh.vehicleNumber
    ),
    requestedVehicleNumber: asStr(o.requestedVehicleNumber ?? o.requested_vehicle_number),
    reason: asStr(o.reason),
    status,
    requestedBy:
      asStr(
        o.requestedBy ??
          o.requested_by ??
          o.vehicleOwnerName ??
          o.vehicle_owner_name ??
          beneficiary.ownerName
      ) || "—",
    vehicleOwnerName: asOptionalStr(
      o.vehicleOwnerName ?? o.vehicle_owner_name ?? beneficiary.ownerName ?? o.requestedBy
    ),
    previousVehicle: Object.keys(prevVeh).length > 0 ? prevVeh : undefined,
    requestedVehicleDetail:
      o.requestedVehicleDetail && typeof o.requestedVehicleDetail === "object"
        ? asRecord(o.requestedVehicleDetail)
        : null,
    createdAt: asStr(o.createdAt ?? o.created_at),
  };
}

export function normalizeCheckpoint(raw: unknown): NormalizedCheckpoint {
  const o = asRecord(raw);
  const loc = asRecord(o.location);
  const coords = Array.isArray(loc.coordinates) ? loc.coordinates : [];
  const addrObj = asRecord(o.address);
  const formattedAddress =
    typeof o.address === "string"
      ? o.address
      : [
          asStr(o.streetAddress),
          asStr(addrObj.municipality),
          asStr(addrObj.district),
          asStr(addrObj.state),
        ]
          .filter(Boolean)
          .join(", ");

  return {
    checkpointId: asNum(
      o.checkpointId ??
        o.checkpoint_id ??
        o.virtualCheckpointId ??
        o.virtual_checkpoint_id ??
        o.id
    ),
    name: asStr(o.name ?? o.checkPointName ?? o.checkpointName ?? o.checkpoint_name),
    address: asOptionalStr(formattedAddress || o.locationName) ?? undefined,
    latitude: asNum(o.latitude ?? o.lat ?? loc.lat ?? coords[0]),
    longitude: asNum(o.longitude ?? o.lng ?? o.lon ?? loc.lng ?? coords[1]),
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

export function normalizeTqmsUserRow(raw: unknown, idx = 0): TqmsUserRow {
  const o = asRecord(raw);
  const u = asRecord(o.user);
  const fullName =
    asStr(o.name ?? o.fullName ?? o.full_name ?? u.fullName ?? u.full_name) ||
    [
      asStr(u.firstName ?? u.first_name ?? o.firstName ?? o.first_name),
      asStr(u.middleName ?? u.middle_name ?? o.middleName ?? o.middle_name),
      asStr(u.lastName ?? u.last_name ?? o.lastName ?? o.last_name),
    ]
      .filter(Boolean)
      .join(" ") ||
    asStr(u.companyName ?? u.company_name ?? o.companyName ?? o.company_name) ||
    "—";

  const statusRaw = asStr(
    o.status ??
      u.status ??
      (o.tqmsVerified === true || u.tqmsVerified === true ? "APPROVED" : "PENDING")
  ).toUpperCase();

  return {
    id: asNum(
      o.id ??
        o.tqmsUserId ??
        o.userId ??
        u.userId ??
        o.vehicleOwnerId ??
        o.tqmsId ??
        idx + 1,
      idx + 1
    ),
    userId:
      o.userId !== undefined
        ? asNum(o.userId)
        : u.userId !== undefined
        ? asNum(u.userId)
        : undefined,
    tqmsId: (o.tqmsId ?? o.tqms_id ?? o.tqmsUserId ?? undefined) as
      | string
      | number
      | undefined,
    vehicleNumber:
      asStr(
        u.vehicleNumber ?? u.vehicle_number ?? o.vehicleNumber ?? o.vehicle_number
      ) || "—",
    name: fullName,
    contactNumber:
      asStr(
        u.contactNumber ?? u.contact_number ?? o.contactNumber ?? o.contact_number
      ) || "—",
    ownerType:
      asStr(
        u.vehicleOwnerType ??
          u.ownerType ??
          o.vehicleOwnerType ??
          o.ownerType ??
          o.owner_type ??
          u.vehicleOwnerCategory ??
          o.vehicleOwnerCategory ??
          o.category
      ) || (u.companyName || o.companyName ? "COMPANY" : "INDIVIDUAL"),
    status: statusRaw || "PENDING",
    email: asOptionalStr(u.email ?? o.email),
    address: asOptionalStr(u.address ?? o.address),
    createdAt: asOptionalStr(o.createdAt ?? o.created_at ?? u.createdAt ?? u.created_at),
    raw: o,
  };
}
