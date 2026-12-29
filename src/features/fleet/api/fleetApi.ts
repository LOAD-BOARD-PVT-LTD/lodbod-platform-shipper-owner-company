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
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { normalizeCheckpoint } from "./fleetNormalizers";

export interface ListQuery {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  [key: string]: string | number | boolean | undefined;
}

export const fleetApi = {
  // Reference data (cached via BFF reference endpoint)
  getReference<T = unknown>(
    kind:
      | "units"
      | "vehicle-types"
      | "vehicle-categories"
      | "plate-colors"
      | "policy-types"
      | "insurance-companies"
      | "sthaniya"
      | "divisions"
  ) {
    return bffFetch<T>(`/api/bff/reference/${kind}`);
  },

  // Vehicles
  listVehicles(query?: ListQuery) {
    return bffProxy<VehicleDto[]>("vehicle", { query });
  },
  filterVehicles(body: Record<string, unknown>, query?: ListQuery) {
    return bffProxy<VehicleDto[]>("vehicle/filter", {
      method: "POST",
      query,
      body,
    });
  },
  partialSearchVehicles(search: string) {
    return bffProxy<VehicleDto[]>("vehicle/partial-search", {
      method: "POST",
      body: { search },
    });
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
    const trimmed = vehicleNumber.trim();
    if (!trimmed) return true;
    const res = await bffProxy<Record<string, unknown>>("vehicle/unique-vehicle-number", {
      method: "POST",
      body: {
        vehicleNumber: trimmed,
        ...(excludeVehicleId !== undefined ? { vehicleId: excludeVehicleId } : {}),
      },
    });
    if (!res.success || !res.data || typeof res.data !== "object") {
      return true;
    }
    const d = res.data as Record<string, unknown>;
    if (typeof d.exists === "boolean") return !d.exists;
    if (typeof d.isUnique === "boolean") return d.isUnique;
    if (typeof d.available === "boolean") return d.available;
    // Legacy Rust returns { vehicle: true } when duplicate exists
    if (typeof d.vehicle === "boolean") return !d.vehicle;
    return true;
  },
  getUnassignedDrivers(query?: ListQuery) {
    return bffProxy<DriverDto[]>("vehicle/unassign-driver", { query });
  },
  getVehicleDrivers(vehicleId: number | string) {
    return bffProxy<DriverDto[]>(`vehicle/get-driver/${vehicleId}`);
  },
  assignDriver(vehicleId: number, driverId: number | null) {
    return bffProxy<{ updated: boolean }>("vehicle/assign-driver", {
      method: "POST",
      body: {
        vehicleId,
        driverId: driverId ?? "",
      },
    });
  },
  toggleContractVehicle(vehicleId: number | string, contractVehicle: boolean) {
    return bffProxy<{ updated: boolean }>(`vehicle/contract-vehicle/${vehicleId}`, {
      method: "PUT",
      body: { contractVehicle },
    });
  },
  transferOwnership(
    vehicleId: number,
    vehicleOwnerId: number,
    vehicleOwnerName: string,
    transferFromUser?: number
  ) {
    return bffProxy<{ updated: boolean }>("vehicle/transfer-ownership", {
      method: "PUT",
      body: {
        vehicleId,
        vehicleOwnerId,
        vehicleOwnerName,
        transferToUser: vehicleOwnerId,
        ...(transferFromUser ? { transferFromUser } : {}),
      },
    });
  },
  shiftVehicleOwner(vehicleId: number | string, payload: Record<string, unknown>) {
    return bffProxy<{ updated: boolean }>(`vehicle/shift-owner/${vehicleId}`, {
      method: "POST",
      body: payload,
    });
  },
  updateVehicleStatus(vehicleId: number, status: string) {
    return bffProxy<{ updated: boolean }>(`vehicle/vehicle-status/${vehicleId}`, {
      method: "PUT",
      body: { id: vehicleId, vehicleStatus: status, status },
    });
  },
  vehicleAction(vehicleId: number | string, payload: Record<string, unknown>) {
    return bffProxy<{ updated?: boolean; message?: string }>(`vehicle/vehicle-action/${vehicleId}`, {
      method: "POST",
      body: payload,
    });
  },

  // Vehicle Categories
  listVehicleCategories(query?: ListQuery) {
    return bffProxy<VehicleCategory[]>("vehicle/vehicle-categories", { query });
  },
  getVehicleCategory(id: number | string) {
    return bffProxy<VehicleCategory>(`vehicle/vehicle-category/${id}`);
  },
  createVehicleCategory(payload: Partial<VehicleCategory> & Record<string, unknown>) {
    return bffProxy<VehicleCategory>("vehicle/vehicle-categories", {
      method: "POST",
      body: payload,
    });
  },
  updateVehicleCategory(id: number | string, payload: Partial<VehicleCategory> & Record<string, unknown>) {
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
  createVehicleType(payload: Partial<VehicleType> & Record<string, unknown>) {
    return bffProxy<VehicleType>("vehicle/vehicle-types", {
      method: "POST",
      body: payload,
    });
  },
  updateVehicleType(id: number | string, payload: Partial<VehicleType> & Record<string, unknown>) {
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

  // Drivers & Owners & TQMS Users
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
  listVehicleOwnersV2(query?: ListQuery) {
    return bffProxy<VehicleOwnerDto[]>("auth/vehicle-owners/v2", { query });
  },
  listTqmsUsers(query?: ListQuery) {
    return bffProxy<unknown[]>("users/tqms-user", { query });
  },
  submitTqmsUserAction(payload: Record<string, unknown>) {
    return bffProxy<{ updated?: boolean; message?: string }>("users/tqms-user", {
      method: "POST",
      body: payload,
    });
  },

  // Trips
  listTrips(query?: ListQuery) {
    return bffProxy<TripDto[]>("trip/v2", { query });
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
  deleteTrip(id: number | string) {
    return bffProxy<{ deleted: boolean }>(`trip/${id}`, { method: "DELETE" });
  },
  transitionTripStatus(id: number | string, status: TripDto["status"], remarks?: string) {
    return bffProxy<{ updated: boolean }>(`trip/status/${id}`, {
      method: "POST",
      body: { status, tripStatus: status, remarks },
    });
  },

  // Shift Requests
  listShiftRequests(query?: ListQuery) {
    return bffProxy<VehicleShiftRequestDto[]>("trip/vehicle-change-request", { query });
  },
  getShiftRequest(id: number | string) {
    return bffProxy<VehicleShiftRequestDto>(`trip/vehicle-change-request/${id}`);
  },
  updateShiftRequest(
    id: number | string,
    status: "APPROVED" | "REJECTED" | "accepted" | "rejected",
    reason?: string,
    vehicleId?: number
  ) {
    return bffProxy<{ updated: boolean }>(`trip/vehicle-change-request/${id}`, {
      method: "PUT",
      body: {
        status,
        ...(reason ? { reason } : {}),
        ...(vehicleId ? { vehicleId } : {}),
      },
    });
  },
  shiftTripVehicle(id: number | string, payload: Record<string, unknown>) {
    return bffProxy<{ updated: boolean }>(`trip/vehicle-shift/${id}`, {
      method: "PUT",
      body: payload,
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
    if (payload.shiftType === "OWN" && payload.requestedVehicleId) {
      const shiftBody = {
        tripId,
        tripCode: payload.tripCode,
        currentVehicleNumber: payload.currentVehicleNumber,
        requestedVehicleId: payload.requestedVehicleId,
        vehicleId: payload.requestedVehicleId,
        requestedVehicleNumber: payload.requestedVehicleNumber,
        reason: payload.reason,
        shiftType: "OWN",
      };
      return bffProxy<VehicleShiftRequestDto>(`trip/vehicle-shift/${tripId}`, {
        method: "PUT",
        body: shiftBody,
      });
    }
    const changeBody = {
      tripId,
      tripCode: payload.tripCode,
      currentVehicleNumber: payload.currentVehicleNumber,
      ...(payload.requestedVehicleId ? { requestedVehicleId: payload.requestedVehicleId } : {}),
      requestedVehicleNumber: payload.requestedVehicleNumber,
      reason: payload.reason,
      shiftType: payload.shiftType ?? "OTHERS",
    };
    return bffProxy<VehicleShiftRequestDto>(`trip/vehicle-change/${tripId}`, {
      method: "PUT",
      body: changeBody,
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
    const list = unwrapList<unknown>(res.data, ["items", "checkpoints", "allCheckpoints", "data"]).map(
      normalizeCheckpoint
    );
    const found = list.find((cp) => String(cp.checkpointId) === String(id)) ?? null;
    return {
      success: Boolean(found),
      data: found,
      error: found ? null : { code: "NOT_FOUND", message: "Checkpoint not found" },
    };
  },
  createCheckpoint(payload: Partial<VirtualCheckpointDto> & Record<string, unknown>) {
    return bffProxy<VirtualCheckpointDto>("vehicle/virtual-checkpoint", {
      method: "POST",
      body: payload,
    });
  },
  updateCheckpoint(id: number | string, payload: Partial<VirtualCheckpointDto> & Record<string, unknown>) {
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
  getPendingVehicleDetail(id: number | string) {
    return bffProxy<VehicleDto>(`vehicle/tqms/vehicle/${id}`);
  },
  submitVehicleApproval(payload: {
    vehicleId: number;
    action: "APPROVE" | "REJECT" | "EDIT_REQUEST";
    reason?: string;
    requestedVehicleNumber?: string;
    contactNumber?: string;
  }) {
    const mappedApprovalStatus =
      payload.action === "APPROVE"
        ? "APPROVED"
        : payload.action === "REJECT"
        ? "REJECTED"
        : "EDIT_REQUESTED";

    return bffProxy<{ updated: boolean }>("vehicle/vehicle-approval", {
      method: "POST",
      body: {
        vehicleId: payload.vehicleId,
        action: payload.action,
        approvalStatus: mappedApprovalStatus,
        status: mappedApprovalStatus.toLowerCase(),
        ...(payload.requestedVehicleNumber
          ? {
              vehicleNumber: payload.requestedVehicleNumber,
              editRequestedNumber: payload.requestedVehicleNumber,
            }
          : {}),
        ...(payload.reason ? { reason: payload.reason, reviewReason: payload.reason } : {}),
        ...(payload.contactNumber ? { contactNumber: payload.contactNumber } : {}),
      },
    });
  },

  // Live Locations & Batch Reverse Geocode
  listVehicleLocations() {
    return bffProxy<VehicleLocationPoint[]>("vehicle/vehicle-locations");
  },
  reverseGeocodeBatch(
    coordinates: ReverseGeocodeRequestItem[]
  ): Promise<ApiEnvelope<ReverseGeocodeResultItem[]>> {
    return bffFetch<ReverseGeocodeResultItem[]>("/api/bff/geo/reverse-batch", {
      method: "POST",
      body: { coordinates },
    });
  },
};
