import { unwrapList } from "@/features/shared/utils/dataUtils";

export interface NormalizedRequestOrderRow {
  rowKey: string;
  orderId: number;
  bidRequestId: number;
  vehicleSpecificationId: number;
  needNumber: string;
  requestNumber: string;
  orderNumber: string;
  vehicleTypeName: string;
  pickup: string;
  drop: string;
  pickupDate?: string;
  deliveryDate?: string;
  pickupTimeFrom?: string;
  pickupTimeTo?: string;
  deliveryTimeFrom?: string;
  deliveryTimeTo?: string;
  expiredAt?: string;
  createdBy: string;
  weightLabel: string;
  weightValue: number;
  bestBidPrice: number | null;
  orderType: string;
  noOfBids: number;
  status: string;
  shipmentMaterials: string[];
  acceptedBidRequestId?: number;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

function nonEmptyString(v: unknown): string | null {
  if (typeof v === "string" && v.trim().length > 0) return v.trim();
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return null;
}

function formatLocationObj(loc: unknown): string | null {
  if (typeof loc === "string" && loc.trim()) return loc.trim();
  const obj = asRecord(loc);
  if (!obj) return null;

  const direct = nonEmptyString(obj.locationName ?? obj.location_name ?? obj.address);
  if (direct) return direct;

  const street = nonEmptyString(obj.streetAddress ?? obj.street_address);
  const div =
    asRecord(obj.administrativeDivision ?? obj.administrative_division) ?? obj;
  const municipality = nonEmptyString(
    div.municipality ?? div.localBody ?? div.municipalityName ?? div.municipality_name
  );
  const district = nonEmptyString(div.district ?? div.districtName ?? div.district_name);
  const state = nonEmptyString(
    div.state ?? div.province ?? div.provinceName ?? div.province_name
  );

  const parts = [street, municipality, district, state].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}

function titleCaseOrderType(raw: string): string {
  const cleaned = raw.trim().replace(/[_-]+/g, " ");
  if (!cleaned) return "Normal";
  return cleaned.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function toFiniteNumber(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function extractListTotal(raw: unknown, fallbackLen: number): number {
  const obj = asRecord(raw);
  if (obj) {
    const direct = toFiniteNumber(obj.total ?? obj.count ?? obj.totalCount ?? obj.total_count);
    if (direct !== null) return direct;
    const nestedData = asRecord(obj.data);
    if (nestedData) {
      const nestedTotal = toFiniteNumber(nestedData.total ?? nestedData.count);
      if (nestedTotal !== null) return nestedTotal;
    }
  }
  return fallbackLen;
}

export function normalizeRequestOrderList(raw: unknown): NormalizedRequestOrderRow[] {
  const items = unwrapList<unknown>(raw, [
    "items",
    "orders",
    "bidRequests",
    "requests",
    "data",
  ]);
  return items.map((item, idx) => normalizeRequestOrderRow(item, idx));
}

export function normalizeRequestOrderRow(
  raw: unknown,
  fallbackIndex = 0
): NormalizedRequestOrderRow {
  const obj = asRecord(raw) ?? {};

  const orderId = toFiniteNumber(obj.orderId ?? obj.order_id) ?? 0;
  const bidRequestId =
    toFiniteNumber(obj.bidRequestId ?? obj.bid_request_id) ??
    toFiniteNumber(asRecord(obj.acceptedBid ?? obj.accepted_bid)?.bidRequestId) ??
    0;
  const specArr = Array.isArray(obj.vehicleSpecification ?? obj.vehicle_specification)
    ? (obj.vehicleSpecification ?? obj.vehicle_specification) as unknown[]
    : null;
  const firstSpec = specArr ? asRecord(specArr[0]) : null;

  const explicitVehicleSpecId = toFiniteNumber(
    obj.vehicleSpecificationId ??
      obj.vehicle_specification_id ??
      firstSpec?.vehicleSpecificationId ??
      firstSpec?.vehicle_specification_id
  );
  const vehicleSpecificationId =
    explicitVehicleSpecId ??
    (bidRequestId > 0 ? bidRequestId : undefined) ??
    (orderId > 0 ? orderId : 0);

  const rowKey =
    explicitVehicleSpecId && explicitVehicleSpecId > 0
      ? `spec-${explicitVehicleSpecId}-${orderId}-${bidRequestId}`
      : bidRequestId > 0
      ? `req-${bidRequestId}-${fallbackIndex}`
      : orderId > 0
      ? `ord-${orderId}-${fallbackIndex}`
      : `row-${fallbackIndex}`;

  const needNumber =
    nonEmptyString(
      obj.needNumber ?? obj.need_number ?? obj.orderCode ?? obj.order_code
    ) ?? "N/A";

  const requestNumber =
    nonEmptyString(
      obj.requestNumber ??
        obj.request_number ??
        firstSpec?.requestNumber ??
        firstSpec?.request_number
    ) ?? (bidRequestId > 0 ? `REQ-${bidRequestId}` : "N/A");

  const orderNumber =
    nonEmptyString(
      obj.orderNumber ?? obj.order_number ?? obj.orderCode ?? obj.order_code
    ) ?? "N/A";

  const vehTypeObj = asRecord(obj.vehicleType ?? obj.vehicle_type);
  const vehicleTypeName =
    nonEmptyString(
      vehTypeObj?.typeName ??
        vehTypeObj?.type_name ??
        vehTypeObj?.name ??
        obj.vehicleTypeName ??
        obj.vehicle_type_name
    ) ?? "-";

  const locSpecs =
    (Array.isArray(obj.locationSpecification ?? obj.location_specification)
      ? ((obj.locationSpecification ?? obj.location_specification) as unknown[])
      : null) ??
    (Array.isArray(firstSpec?.locationSpecification ?? firstSpec?.location_specification)
      ? ((firstSpec?.locationSpecification ?? firstSpec?.location_specification) as unknown[])
      : null);
  const firstLocSpec = locSpecs ? asRecord(locSpecs[0]) : null;
  const pickupArr = Array.isArray(
    firstLocSpec?.pickupLocation ?? firstLocSpec?.pickup_location
  )
    ? ((firstLocSpec?.pickupLocation ?? firstLocSpec?.pickup_location) as unknown[])
    : null;
  const deliveryArr = Array.isArray(
    firstLocSpec?.deliveryLocation ?? firstLocSpec?.delivery_location
  )
    ? ((firstLocSpec?.deliveryLocation ?? firstLocSpec?.delivery_location) as unknown[])
    : null;
  const pickupLocObj = pickupArr ? asRecord(pickupArr[0]) : null;
  const deliveryLocObj = deliveryArr ? asRecord(deliveryArr[0]) : null;

  const pickup =
    formatLocationObj(pickupLocObj) ??
    formatLocationObj(obj.pickupLocation ?? obj.pickup_location) ??
    formatLocationObj(obj.pickup) ??
    "-";
  const drop =
    formatLocationObj(deliveryLocObj) ??
    formatLocationObj(obj.deliveryLocation ?? obj.delivery_location) ??
    formatLocationObj(obj.dropLocation ?? obj.drop_location ?? obj.delivery ?? obj.drop) ??
    "-";

  const pickupDate =
    nonEmptyString(pickupLocObj?.date ?? obj.pickupDate ?? obj.pickup_date) ?? undefined;
  const deliveryDate =
    nonEmptyString(deliveryLocObj?.date ?? obj.deliveryDate ?? obj.delivery_date) ?? undefined;
  const pickupTimeFrom =
    nonEmptyString(pickupLocObj?.timeFrom ?? pickupLocObj?.time_from) ?? undefined;
  const pickupTimeTo =
    nonEmptyString(pickupLocObj?.timeTo ?? pickupLocObj?.time_to) ?? undefined;
  const deliveryTimeFrom =
    nonEmptyString(deliveryLocObj?.timeFrom ?? deliveryLocObj?.time_from) ?? undefined;
  const deliveryTimeTo =
    nonEmptyString(deliveryLocObj?.timeTo ?? deliveryLocObj?.time_to) ?? undefined;
  const expiredAt =
    nonEmptyString(obj.expiredAt ?? obj.expired_at) ?? undefined;

  const createdRole = nonEmptyString(obj.createdRole ?? obj.created_role);
  const createdUser = nonEmptyString(
    obj.createdUser ?? obj.created_user ?? obj.createdByName ?? obj.created_by_name
  );
  const createdBy =
    createdRole && createdUser
      ? `${createdRole} (${createdUser})`
      : nonEmptyString(
          obj.createdBy ?? obj.created_by ?? createdUser ?? createdRole ?? obj.shipperName ?? obj.shipper_name
        ) ?? "-";

  const rawWeight = toFiniteNumber(
    obj.weight ?? obj.totalWeight ?? obj.total_weight
  );
  const unitName = nonEmptyString(
    obj.unit ?? obj.unitName ?? obj.unit_name ?? asRecord(obj.unit)?.unitName
  );
  const weightValue = rawWeight ?? 0;
  const weightLabel =
    rawWeight !== null
      ? unitName
        ? `${rawWeight} ${unitName}`
        : `${rawWeight}`
      : "N/A";

  const bestBidPrice = toFiniteNumber(
    obj.bestBidPrice ??
      obj.best_bid_price ??
      obj.offerPrice ??
      obj.offer_price ??
      obj.estimatedPrice ??
      obj.estimated_price
  );

  const nestedOrder = asRecord(obj.order);
  const rawOrderType = nonEmptyString(
    obj.orderType ??
      obj.order_type ??
      nestedOrder?.orderType ??
      nestedOrder?.order_type
  );
  const isContract = Boolean(
    obj.isContract ?? obj.is_contract ?? obj.contractId ?? obj.contract_id
  );
  const orderType = rawOrderType
    ? titleCaseOrderType(rawOrderType)
    : isContract
    ? "Contract"
    : "Normal";

  const noOfBids =
    toFiniteNumber(
      obj.noOfBids ??
        obj.no_of_bids ??
        obj.numberOfBids ??
        obj.number_of_bids ??
        obj.bidCount ??
        obj.bid_count
    ) ?? 0;

  const status = nonEmptyString(obj.status ?? obj.requestStatus ?? obj.orderStatus) ?? "NEW";

  const rawMats = obj.shipmentMaterials ?? obj.shipment_materials;
  const shipmentMaterials = Array.isArray(rawMats)
    ? rawMats.filter((m): m is string => typeof m === "string" && m.trim().length > 0)
    : typeof rawMats === "string" && rawMats.trim()
    ? rawMats.split(",").map((m) => m.trim()).filter(Boolean)
    : [];

  const acceptedBid = asRecord(obj.acceptedBid ?? obj.accepted_bid);
  const acceptedBidRequestId =
    toFiniteNumber(
      acceptedBid?.bidRequestId ?? acceptedBid?.bid_request_id ?? obj.acceptedBidRequestId
    ) ?? undefined;

  return {
    rowKey,
    orderId,
    bidRequestId,
    vehicleSpecificationId,
    needNumber,
    requestNumber,
    orderNumber,
    vehicleTypeName,
    pickup,
    drop,
    pickupDate,
    deliveryDate,
    pickupTimeFrom,
    pickupTimeTo,
    deliveryTimeFrom,
    deliveryTimeTo,
    expiredAt,
    createdBy,
    weightLabel,
    weightValue,
    bestBidPrice,
    orderType,
    noOfBids,
    status,
    shipmentMaterials,
    acceptedBidRequestId,
  };
}

export function isTimestampExpired(iso?: string): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  return !Number.isNaN(d.getTime()) && d.getTime() < Date.now();
}

export function formatScheduleWindow(
  date?: string,
  timeFrom?: string,
  timeTo?: string
): string {
  if (!date && !timeFrom && !timeTo) return "-";
  const datePart = date ? date.slice(0, 10) : "";
  const timePart =
    timeFrom && timeTo ? `(${timeFrom} - ${timeTo})` : timeFrom || timeTo || "";
  return [datePart, timePart].filter(Boolean).join(" ");
}
