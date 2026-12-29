export interface GeoCoordinate {
  lat: number;
  lng: number;
}

export interface ReverseGeocodeRequestItem {
  lat: number;
  lng: number;
}

export interface ReverseGeocodeResultItem {
  key: string;
  lat: number;
  lng: number;
  label: string;
}

export interface AdministrativeDivision {
  id: number;
  name: string;
  type: "province" | "district" | "municipality";
  parentId?: number;
}

export interface UnitOption {
  unitId: number;
  name: string;
  symbol: string;
}

export interface VehicleCategory {
  vehicleCategoryId: number;
  name: string;
  description?: string;
  status?: "ACTIVE" | "INACTIVE";
  image?: string | null;
  createdAt?: string;
}

export interface VehicleType {
  vehicleTypeId: number;
  name: string;
  vehicleCategoryId: number;
  categoryName?: string;
  capacity?: number;
  unitId?: number;
  unitName?: string;
  axleCount?: number;
  lengthFt?: number;
  widthFt?: number;
  heightFt?: number;
  status?: "ACTIVE" | "INACTIVE";
}

export interface VehicleLocationPoint {
  vehicleId: number;
  vehicleNumber: string;
  vehicleTypeName?: string;
  driverId?: number | null;
  driverName?: string | null;
  driverContact?: string | null;
  vehicleOwnerName?: string | null;
  latitude: number;
  longitude: number;
  speed: number;
  heading: number;
  status: string;
  tripId?: number | null;
  tripStatus?: string | null;
  locationReach?: boolean;
  lastUpdated: string;
}

export interface VehicleDto {
  vehicleId: number;
  vehicleNumber: string;
  plateType: "ZONAL" | "PROVINCIAL" | "EMBOSSED";
  plateColor?: string;
  vehicleTypeId: number;
  vehicleTypeName?: string;
  vehicleCategoryId?: number;
  vehicleCategoryName?: string;
  vehicleOwnerId: number;
  vehicleOwnerName?: string;
  driverId?: number | null;
  driverName?: string | null;
  capacity: number;
  unitName?: string;
  status: string;
  approvalStatus: "APPROVED" | "PENDING" | "REJECTED" | "DECLINED" | "EDIT_REQUESTED" | "TQMS_PENDING" | "AWAITING_ADMIN";
  subscriptionPlanName?: string | null;
  subscriptionExpiryDate?: string | null;
  blueBookExpiry?: string | null;
  insuranceExpiry?: string | null;
  routePermitExpiry?: string | null;
  fitnessExpiry?: string | null;
  isContractVehicle?: boolean;
  documents?: Array<{
    documentId: number;
    type: string;
    fileUrl: string;
    expiryDate?: string | null;
  }>;
  createdAt: string;
}

export interface DriverDto {
  driverId: number;
  userId?: number;
  firstName: string;
  middleName?: string | null;
  lastName: string;
  fullName: string;
  email?: string | null;
  contactNumber: string;
  licenseNumber: string;
  licenseExpiry?: string | null;
  citizenshipNumber?: string | null;
  vehicleOwnerId?: number;
  vehicleOwnerName?: string;
  assignedVehicleId?: number | null;
  assignedVehicleNumber?: string | null;
  status: "ACTIVE" | "INACTIVE" | "PENDING" | "BLOCKED";
  tqmsStatus?: string;
  createdAt: string;
}

export interface ShipperDto {
  shipperId: number;
  userId: number;
  companyName: string;
  contactPersonName: string;
  email: string;
  contactNumber: string;
  panNumber?: string | null;
  address?: string | null;
  isApproved: boolean;
  tripAccess?: boolean;
  totalOrders?: number;
  status: "ACTIVE" | "PENDING" | "BLOCKED" | "INACTIVE";
  createdAt: string;
}

export interface VehicleOwnerDto {
  vehicleOwnerId: number;
  userId: number;
  companyName?: string | null;
  fullName: string;
  email: string;
  contactNumber: string;
  panNumber?: string | null;
  totalVehicles: number;
  pointsBalance: number;
  isApproved: boolean;
  tqmsVerified?: boolean;
  status: "ACTIVE" | "PENDING" | "BLOCKED" | "INACTIVE";
  createdAt: string;
}

export interface OrderLocationDetail {
  locationName: string;
  resolvedLabel?: string;
  lat: number;
  lng: number;
  date: string;
  startTime: string;
  endTime: string;
  contactPersonName: string;
  contactPersonNumber: string;
  labourCount?: number;
}

export interface OrderVehicleSpecificationDto {
  vehicleSpecificationId: number;
  vehicleTypeId: number;
  vehicleTypeName: string;
  weight: number;
  unitName: string;
  offerPrice?: number;
  quantity?: number;
  pickupLabour?: number;
  deliveryLabour?: number;
  remarks?: string;
}

export interface OrderDto {
  orderId: number;
  orderCode: string;
  shipperId: number;
  shipperName: string;
  status: "NEW" | "DRAFT" | "BIDDING" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED" | "EXPIRED";
  shipmentMaterials: string[];
  shipmentNature: string[];
  totalWeight: number;
  unitName: string;
  estimatedPrice?: number;
  pickup: OrderLocationDetail;
  delivery: OrderLocationDetail;
  vehicleSpecifications: OrderVehicleSpecificationDto[];
  expiresAt?: string;
  createdAt: string;
}

export interface BidRequestDto {
  bidRequestId: number;
  orderId: number;
  orderCode: string;
  vehicleSpecificationId: number;
  vehicleTypeName: string;
  shipperName: string;
  pickupLocation: string;
  deliveryLocation: string;
  pickupDate: string;
  deliveryDate: string;
  weight: number;
  unitName: string;
  offerPrice: number;
  bidCount: number;
  status: "NEW" | "ACCEPTED" | "REJECTED" | "EXPIRED" | "CANCELLED" | "PAID";
  expiresAt: string;
  createdAt: string;
}

export interface BidItemDto {
  bidId: number;
  bidRequestId: number;
  orderId: number;
  vehicleOwnerId: number;
  vehicleOwnerName: string;
  vehicleId: number;
  vehicleNumber: string;
  driverName?: string;
  bidAmount: number;
  status: "PENDING" | "ACCEPTED" | "REJECTED" | "CANCELLED" | "PAID";
  remarks?: string;
  createdAt: string;
}

export interface TripDto {
  tripId: number;
  tripCode: string;
  orderId?: number | null;
  orderCode?: string | null;
  vehicleId: number;
  vehicleNumber: string;
  vehicleTypeName?: string;
  driverId: number;
  driverName: string;
  driverContact?: string;
  shipperName?: string;
  vehicleOwnerName?: string;
  pickupLocation: string;
  pickupLabel?: string;
  pickupLat: number;
  pickupLng: number;
  deliveryLocation: string;
  deliveryLabel?: string;
  deliveryLat: number;
  deliveryLng: number;
  status:
    | "created"
    | "journey_started"
    | "en_route"
    | "on_hold"
    | "resume_journey"
    | "completed"
    | "cancelled";
  scheduledDate?: string;
  startedAt?: string | null;
  completedAt?: string | null;
  estimatedDistanceKm?: number;
  currentLat?: number;
  currentLng?: number;
  createdAt: string;
}

export interface VehicleShiftRequestDto {
  shiftRequestId: number;
  tripId: number;
  tripCode: string;
  currentVehicleNumber: string;
  requestedVehicleNumber: string;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  requestedBy: string;
  createdAt: string;
}

export interface VirtualCheckpointDto {
  checkpointId: number;
  name: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  vehicleOwnerId?: number;
  status: "ACTIVE" | "INACTIVE";
  createdAt: string;
}

export interface ContractDto {
  contractId: number;
  contractNumber: string;
  contractType: "SHIPPER" | "VEHICLE_OWNER" | "FIXED_VEHICLE" | "VARIABLE_VEHICLE";
  partyName: string;
  startDate: string;
  endDate: string;
  status: "ACTIVE" | "DRAFT" | "EXPIRED" | "TERMINATED";
  totalVehicles?: number;
  rateAmount?: number;
  rateUnit?: string;
  notes?: string;
  createdAt: string;
}

export interface DigitalContractDto {
  digitalContractId: number;
  title: string;
  template: string;
  version: string;
  isActive: boolean;
  updatedAt: string;
}

export interface SubscriptionPlanDto {
  planId: number;
  planName: string;
  tier: "basic" | "silver" | "gold" | "platinum";
  description: string;
  features: string[];
  prices: Array<{
    planPriceId: number;
    duration: string;
    price: number;
    VATRate: number;
    taxable: boolean;
    gracePeriod: number;
  }>;
}

export interface PaymentTransactionDto {
  paymentId: number;
  validationTraceId: string;
  txnId?: string;
  paymentType: "SUBSCRIPTION" | "TRANSACTION" | "POINT_PURCHASE";
  partner: "CONNECT_IPS" | "NEPAL_PAY" | "ESEWA" | "KHALTI";
  amount: number;
  taxAmount: number;
  totalAmount: number;
  status: "PENDING" | "PARSED" | "COMPLETED" | "FAILED";
  referenceCode?: string;
  payerName?: string;
  createdAt: string;
}

export interface RefundRequestDto {
  refundId: number;
  refundType: "TRANSACTION_CANCELLATION" | "SUBSCRIPTION_CANCELLATION" | "POINT_REFUND";
  requesterName: string;
  referenceCode: string;
  amount: number;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "PROCESSED";
  createdAt: string;
}

export interface PromotionCodeDto {
  promotionId: number;
  code: string;
  title: string;
  discountType: "PERCENTAGE" | "FLAT";
  discountValue: number;
  maxDiscount?: number;
  minOrderAmount?: number;
  validFrom: string;
  validTo: string;
  usageLimit?: number;
  usedCount: number;
  status: "ACTIVE" | "EXPIRED" | "INACTIVE";
}

export interface ContentItemDto {
  contentId: number;
  contentType: "TUTORIAL" | "PROMOTIONAL";
  title: string;
  description: string;
  mediaUrl?: string;
  targetAudience: "ALL" | "SHIPPER" | "VEHICLE_OWNER" | "DRIVER";
  status: "PUBLISHED" | "DRAFT";
  createdAt: string;
}

export interface NotificationDto {
  notificationId: number;
  title: string;
  body: string;
  type: "order" | "trip" | "driver" | "vehicle" | "other";
  isRead: boolean;
  linkUrl?: string;
  createdAt: string;
}

export interface RoleDto {
  roleId: number;
  roleName: string;
  roleCode: string;
  description?: string;
  systemDefault: number;
  permissions: string[];
  userCount?: number;
}

export interface DashboardVehicleOwnerSummaryItem {
  id: number;
  name: string;
  contactNumber: string;
  ownerType: string;
  status: string;
}

export interface DashboardTripSummaryItem {
  id: number;
  tripNumber: string;
  vehicleNumber: string;
  from: string;
  to: string;
  tripStatus: string;
}

export interface DashboardShipperSummaryItem {
  id: number;
  name: string;
  contactNumber: string;
  status: string;
}

export interface DashboardDriverSummaryItem {
  id: number;
  name: string;
  contactNumber: string;
  assignedVehicle: string;
  vehicleOwner: string;
  status: string;
}

export interface DashboardSummaryDto {
  roleCode: string;
  kpis: Array<{
    key: string;
    label: string;
    value: number | string;
    delta?: string;
    tone?: "primary" | "success" | "warning" | "danger" | "info";
  }>;
  chartSeries: {
    labels: string[];
    orders: number[];
    trips: number[];
    revenue: number[];
  };
  vehicleStatusBreakdown: Array<{
    label: string;
    count: number;
  }>;
  vehicleLocations: VehicleLocationPoint[];
  ongoingTrips: TripDto[];
  recentOrders: OrderDto[];
  announcements: ContentItemDto[];
  vehicleOwnerSummary?: DashboardVehicleOwnerSummaryItem[];
  tripSummary?: DashboardTripSummaryItem[];
  shipperSummary?: DashboardShipperSummaryItem[];
  driverSummary?: DashboardDriverSummaryItem[];
}
