import type { ApiEnvelope } from "@/core/contracts/api";
import type {
  DriverDto,
  GeoCoordinate,
  ReverseGeocodeRequestItem,
  ReverseGeocodeResultItem,
  TripDto,
  UnitOption,
  VehicleCategory,
  VehicleDto,
  VehicleLocationPoint,
  VehicleOwnerDto,
  VehicleShiftRequestDto,
  VehicleType,
  VirtualCheckpointDto,
} from "@/core/contracts/domain";
import { bffFetch, bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "@/features/users-roles/utils";
import { normalizeCheckpoint, normalizeVehicle } from "./fleetNormalizers";

export interface ListQuery {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  [key: string]: string | number | boolean | undefined;
}

export const fleetApi = {
  // Reference data (cached via BFF reference endpoint)
  getReference<T = unknown>(kind: "units" | "vehicle-types" | "vehicle-categories" | "plate-colors" | "policy-types" | "insurance-companies" | "sthaniya" | "divisions") {
    return bffFetch<T>(`/api/bff/reference/${kind}`);
  },

  // Vehicles
  listVehicles(query?: ListQuery) {
    return bffProxy<VehicleDto[]>("vehicle", { query });
  },
  getVehicle(id: number | string) {
    return bffProxy<VehicleDto>(`vehicle/get-vehicle/${id}`);
  },
  createVehicle(payload: Partial<VehicleDto> & Record<string, unknown>) {
    return bffProxy<VehicleDto>("vehicle", { method: "POST", body: payload });
  },
  updateVehicle(id: number | string, payload: Partial<VehicleDto> & Record<string, unknown>) {
    return bffProxy<{ updated: boolean } | VehicleDto>(`vehicle/${id}`, {
      method: "PUT",
      body: payload,
    });
  },
  deleteVehicle(id: number | string) {
    return bffProxy<{ deleted: boolean }>(`vehicle/${id}`, { method: "DELETE" });
  },
  async checkVehicleNumberUnique(vehicleNumber: string, excludeVehicleId?: number): Promise<boolean> {
    const res = await bffProxy<unknown>("vehicle", {
      query: { page: 1, limit: 100 },
    });
    if (!res.success || !res.data) return true;
    const list = unwrapList<unknown>(res.data, ["items", "vehicles", "data"]).map(
      normalizeVehicle
    );
    const normalized = vehicleNumber.trim().toLowerCase();
    return !list.some(
      (v) =>
        v.vehicleNumber.trim().toLowerCase() === normalized &&
        (excludeVehicleId === undefined || v.vehicleId !== excludeVehicleId)
    );
  },
  assignDriver(vehicleId: number, driverId: number | null, driverName?: string | null) {
    return bffProxy<{ updated: boolean }>(`vehicle/${vehicleId}`, {
      method: "PUT",
      body: { driverId, driverName: driverName ?? null },
    });
  },
  transferOwnership(vehicleId: number, vehicleOwnerId: number, vehicleOwnerName: string) {
    return bffProxy<{ updated: boolean }>(`vehicle/${vehicleId}`, {
      method: "PUT",
      body: { vehicleOwnerId, vehicleOwnerName },
    });
  },
  updateVehicleStatus(vehicleId: number, status: string) {
    return bffProxy<{ updated: boolean }>(`vehicle/${vehicleId}`, {
      method: "PUT",
      body: { status },
    });
  },

  // Vehicle Categories
  listVehicleCategories(query?: ListQuery) {
    return bffProxy<VehicleCategory[]>("vehicle/vehicle-categories", { query });
  },
  getVehicleCategory(id: number | string) {
    return bffProxy<VehicleCategory>(`vehicle/vehicle-category/${id}`);
  },
  createVehicleCategory(payload: Partial<VehicleCategory>) {
    return bffProxy<VehicleCategory>("vehicle/vehicle-categories", {
      method: "POST",
      body: payload,
    });
  },
  updateVehicleCategory(id: number | string, payload: Partial<VehicleCategory>) {
    return bffProxy<{ updated: boolean }>(`vehicle/vehicle-category/${id}`, {
      method: "PUT",
      body: payload,
    });
  },
  deleteVehicleCategory(id: number | string) {
    return bffProxy<{ deleted: boolean }>(`vehicle/vehicle-category/${id}`, {
      method: "DELETE",
    });
  },

  // Vehicle Types
  listVehicleTypes(query?: ListQuery) {
    return bffProxy<VehicleType[]>("vehicle/vehicle-types", { query });
  },
  getVehicleType(id: number | string) {
    return bffProxy<VehicleType>(`vehicle/vehicle-types/${id}`);
  },
  createVehicleType(payload: Partial<VehicleType>) {
    return bffProxy<VehicleType>("vehicle/vehicle-types", {
      method: "POST",
      body: payload,
    });
  },
  updateVehicleType(id: number | string, payload: Partial<VehicleType>) {
    return bffProxy<{ updated: boolean }>(`vehicle/vehicle-types/${id}`, {
      method: "PUT",
      body: payload,
    });
  },
  deleteVehicleType(id: number | string) {
    return bffProxy<{ deleted: boolean }>(`vehicle/vehicle-type/${id}`, {
      method: "DELETE",
    });
  },

  // Units
  listUnits() {
    return bffProxy<UnitOption[]>("vehicle/units");
  },

  // Drivers & Owners
  listDrivers(query?: ListQuery) {
    return bffProxy<DriverDto[]>("users/drivers", { query });
  },
  updateDriver(id: number | string, payload: Partial<DriverDto>) {
    return bffProxy<{ updated: boolean }>(`users/driver/${id}`, {
      method: "PUT",
      body: payload,
    });
  },
  listVehicleOwners(query?: ListQuery) {
    return bffProxy<VehicleOwnerDto[]>("auth/vehicle-owners", { query });
  },

  // Trips
  listTrips(query?: ListQuery) {
    return bffProxy<TripDto[]>("trip", { query });
  },
  listCompletedTrips(query?: ListQuery) {
    return bffProxy<TripDto[]>("trip/completed-trip", { query });
  },
  getTrip(id: number | string) {
    return bffProxy<TripDto>(`trip/${id}`);
  },
  getTripCoords(id: number | string) {
    return bffProxy<GeoCoordinate[]>(`trip/coords/${id}`);
  },
  createTrip(payload: Partial<TripDto> & Record<string, unknown>) {
    return bffProxy<TripDto>("trip", { method: "POST", body: payload });
  },
  updateTrip(id: number | string, payload: Partial<TripDto> & Record<string, unknown>) {
    return bffProxy<{ updated: boolean }>(`trip/${id}`, { method: "PUT", body: payload });
  },
  transitionTripStatus(id: number | string, status: TripDto["status"], remarks?: string) {
    return bffProxy<{ updated: boolean }>(`trip/status/${id}`, {
      method: "POST",
      body: { status, remarks },
    });
  },

  // Shift Requests
  listShiftRequests(query?: ListQuery) {
    return bffProxy<VehicleShiftRequestDto[]>("trip/vehicle-change-request", { query });
  },
  updateShiftRequest(id: number | string, status: "APPROVED" | "REJECTED", reason?: string) {
    return bffProxy<{ updated: boolean }>(`trip/vehicle-change-request/${id}`, {
      method: "PUT",
      body: { status, reason },
    });
  },
  submitVehicleChangeRequest(
    tripId: number,
    payload: {
      tripCode?: string;
      requestedVehicleNumber: string;
      requestedVehicleId?: number;
      currentVehicleNumber: string;
      reason: string;
      shiftType?: "OWN" | "OTHERS";
    }
  ) {
    return bffProxy<VehicleShiftRequestDto>(`trip/vehicle-change/${tripId}`, {
      method: "PUT",
      body: {
        tripId,
        tripCode: payload.tripCode,
        currentVehicleNumber: payload.currentVehicleNumber,
        ...(payload.requestedVehicleId ? { requestedVehicleId: payload.requestedVehicleId } : {}),
        requestedVehicleNumber: payload.requestedVehicleNumber,
        reason: payload.reason,
        shiftType: payload.shiftType ?? (payload.requestedVehicleId ? "OWN" : "OTHERS"),
      },
    });
  },

  // Virtual Checkpoints
  listCheckpoints(query?: ListQuery) {
    return bffProxy<VirtualCheckpointDto[]>("vehicle/virtual-checkpoint", { query });
  },
  async getCheckpoint(id: number | string) {
    const res = await bffProxy<unknown>("vehicle/virtual-checkpoint");
    if (!res.success || !res.data) {
      return {
        ...res,
        data: null,
      };
    }
    const list = unwrapList<unknown>(res.data, ["items", "checkpoints", "data"]).map(
      normalizeCheckpoint
    );
    const found =
      list.find((cp) => String(cp.checkpointId) === String(id)) ?? null;
    return {
      success: Boolean(found),
      data: found,
      error: found ? null : { code: "NOT_FOUND", message: "Checkpoint not found" },
    };
  },
  createCheckpoint(payload: Partial<VirtualCheckpointDto>) {
    return bffProxy<VirtualCheckpointDto>("vehicle/virtual-checkpoint", {
      method: "POST",
      body: payload,
    });
  },
  updateCheckpoint(id: number | string, payload: Partial<VirtualCheckpointDto>) {
    return bffProxy<{ updated: boolean }>(`vehicle/virtual-checkpoint/${id}`, {
      method: "PUT",
      body: payload,
    });
  },
  deleteCheckpoint(id: number | string) {
    return bffProxy<{ deleted: boolean }>(`vehicle/virtual-checkpoint/${id}`, {
      method: "DELETE",
    });
  },

  // TQMS & Approvals
  listTqmsVehicles(query?: ListQuery) {
    return bffProxy<VehicleDto[]>("vehicle/tqms", { query });
  },
  listRejectedVehicles(query?: ListQuery) {
    return bffProxy<VehicleDto[]>("vehicle/rejected-data", { query });
  },
  getTqmsVehicleDetail(id: number | string) {
    return bffProxy<VehicleDto>(`vehicle/tqms-vehicle/${id}`);
  },
  submitVehicleApproval(payload: {
    vehicleId: number;
    action: "APPROVE" | "REJECT" | "EDIT_REQUEST";
    reason?: string;
    requestedVehicleNumber?: string;
  }) {
    const mappedApprovalStatus =
      payload.action === "APPROVE"
        ? "APPROVED"
        : payload.action === "REJECT"
        ? "REJECTED"
        : "EDIT_REQUESTED";

    return bffProxy<{ updated: boolean }>(`vehicle/${payload.vehicleId}`, {
      method: "PUT",
      body: {
        approvalStatus: mappedApprovalStatus,
        ...(payload.requestedVehicleNumber ? { vehicleNumber: payload.requestedVehicleNumber } : {}),
        ...(payload.reason ? { reviewReason: payload.reason } : {}),
      },
    });
  },

  // Live Locations & Batch Reverse Geocode
  listVehicleLocations() {
    return bffProxy<VehicleLocationPoint[]>("vehicle/vehicle-locations");
  },
  reverseGeocodeBatch(coordinates: ReverseGeocodeRequestItem[]): Promise<ApiEnvelope<ReverseGeocodeResultItem[]>> {
    return bffFetch<ReverseGeocodeResultItem[]>("/api/bff/geo/reverse-batch", {
      method: "POST",
      body: { coordinates },
    });
  },
};
