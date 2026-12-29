"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { EyeOutlined } from "@ant-design/icons";
import { Button, Descriptions, Modal, Tag } from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import { useRouter } from "next/navigation";
import { normalizeVehicle, normalizeVehicleLocation } from "@/features/fleet/api/fleetNormalizers";
import { convertAdToBs } from "@/features/shared/components/NepaliDateInput";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatDateOnly, unwrapList } from "@/features/shared/utils/dataUtils";
import ReportTableShell, { type ReportFilterState } from "./ReportTableShell";

export type StandardReportKind =
  | "vehicle-owner-report"
  | "driver-report"
  | "vehicle-report"
  | "expiry-report"
  | "vehicle-history"
  | "GPS-report"
  | "trip-report"
  | "driver-reports"
  | "declined-vehicle-report"
  | "edit-request-vehicle-report"
  | "shipment-tracking-report"
  | "shipment-dispatch";

interface ColumnSpec {
  key: string;
  title: string;
}

interface GenericReportRow {
  id: string;
  dateIso?: string;
  status?: string;
  tripId?: number;
  searchable: string;
  fields: Record<string, string | number>;
}

const REPORT_META: Record<
  StandardReportKind,
  {
    title: string;
    subtitle: string;
    exportName: string;
    columns: ColumnSpec[];
    statusOptions: Array<{ label: string; value: string }>;
  }
> = {
  "vehicle-owner-report": {
    title: "Vehicle Owner Report",
    subtitle: "Fleet owners, registered address, contact details, and login status",
    exportName: "vehicle_owner_report",
    columns: [
      { key: "name", title: "Name" },
      { key: "address", title: "Address" },
      { key: "contactNumber", title: "Contact Number" },
      { key: "source", title: "Source" },
      { key: "loginStatus", title: "Login Status" },
    ],
    statusOptions: [
      { label: "Logged In", value: "Logged In" },
      { label: "Not Logged In", value: "Not Logged In" },
    ],
  },
  "driver-report": {
    title: "Driver Report",
    subtitle: "Platform-wide registered drivers, owner affiliation, and login status",
    exportName: "driver_report",
    columns: [
      { key: "driverName", title: "Driver's Name" },
      { key: "address", title: "Address" },
      { key: "vehicleOwnerName", title: "Vehicle Owner's Name" },
      { key: "contactNumber", title: "Contact Number" },
      { key: "loginStatus", title: "Login Status" },
    ],
    statusOptions: [
      { label: "Logged In", value: "Logged In" },
      { label: "Not Logged In", value: "Not Logged In" },
    ],
  },
  "vehicle-report": {
    title: "Vehicle Report",
    subtitle: "Fleet inventory with vehicle type, owner, assigned driver, and status",
    exportName: "vehicle_report",
    columns: [
      { key: "vehicleNumber", title: "Vehicle Number" },
      { key: "vehicleType", title: "Vehicle Type" },
      { key: "vehicleOwner", title: "Vehicle Owner" },
      { key: "contactNumber", title: "Contact Number" },
      { key: "vehicleDriver", title: "Vehicle Driver" },
      { key: "status", title: "Status" },
    ],
    statusOptions: [
      { label: "Approved", value: "APPROVED" },
      { label: "Pending", value: "PENDING" },
      { label: "Park", value: "PARK" },
      { label: "En Route", value: "EN_ROUTE" },
    ],
  },
  "expiry-report": {
    title: "Expiry Report",
    subtitle: "Bluebook, insurance, route permit, and check pass expiry tracking",
    exportName: "expiry_report",
    columns: [
      { key: "vehicleNumber", title: "Vehicle Number" },
      { key: "vehicleType", title: "Vehicle Type" },
      { key: "bluebookExpiry", title: "Bluebook Expiry" },
      { key: "insuranceExpiry", title: "Insurance Expiry" },
      { key: "routePermitExpiry", title: "Route Permit Expiry" },
      { key: "checkPassExpiry", title: "Check Pass Expiry" },
    ],
    statusOptions: [
      { label: "Active", value: "ACTIVE" },
      { label: "Expiring Soon", value: "WARNING" },
    ],
  },
  "vehicle-history": {
    title: "Vehicle Log History",
    subtitle: "Historical operational events, corridors, duration, and distance per vehicle",
    exportName: "vehicle_log_history",
    columns: [
      { key: "date", title: "Date" },
      { key: "vehicle", title: "Vehicle" },
      { key: "startDestination", title: "Start Destination" },
      { key: "endDestination", title: "End Destination" },
      { key: "durationHrs", title: "Duration (Hrs)" },
      { key: "distanceKm", title: "Distance (Km)" },
      { key: "vehicleDriver", title: "Vehicle Driver" },
    ],
    statusOptions: [],
  },
  "GPS-report": {
    title: "GPS Report",
    subtitle: "Driver GPS device assignment and live tracking readiness per vehicle",
    exportName: "gps_report",
    columns: [
      { key: "vehicleNumber", title: "Vehicle Number" },
      { key: "vehicleType", title: "Vehicle Type" },
      { key: "vehicleStatus", title: "Vehicle Status" },
      { key: "driverDevice", title: "Driver Device" },
      { key: "driverName", title: "Driver Name" },
      { key: "driverContactNumber", title: "Driver Contact Number" },
      { key: "trackingEnabled", title: "Tracking Enabled" },
    ],
    statusOptions: [
      { label: "En Route", value: "EN_ROUTE" },
      { label: "Parked", value: "PARK" },
    ],
  },
  "trip-report": {
    title: "Trip Report",
    subtitle: "Completed and ongoing freight trips with vehicle, driver, and route audit",
    exportName: "trip_report",
    columns: [
      { key: "date", title: "Date" },
      { key: "tripNo", title: "Trip No." },
      { key: "vehicleNo", title: "Vehicle No." },
      { key: "vehicleType", title: "Vehicle Type" },
      { key: "vehicleDriver", title: "Vehicle Driver" },
      { key: "startDestination", title: "Start Destination" },
      { key: "endDestination", title: "End Destination" },
      { key: "transportCompany", title: "Transport Company" },
      { key: "material", title: "Material" },
    ],
    statusOptions: [
      { label: "En Route", value: "EN_ROUTE" },
      { label: "Completed", value: "COMPLETED" },
      { label: "Journey Started", value: "JOURNEY_STARTED" },
    ],
  },
  "driver-reports": {
    title: "Driver Reports",
    subtitle: "Vehicle owner driver roster, license validity, and assigned vehicles",
    exportName: "owner_driver_reports",
    columns: [
      { key: "driverName", title: "Driver's Name" },
      { key: "contactNumber", title: "Contact Number" },
      { key: "address", title: "Address" },
      { key: "licenseNumber", title: "License Number" },
      { key: "assignedVehicle", title: "Assigned Vehicle" },
    ],
    statusOptions: [
      { label: "Active", value: "ACTIVE" },
      { label: "Pending", value: "PENDING" },
    ],
  },
  "declined-vehicle-report": {
    title: "Declined Vehicle Report",
    subtitle: "Vehicles rejected or declined during TQMS & admin compliance verification",
    exportName: "declined_vehicle_report",
    columns: [
      { key: "rejectDate", title: "Reject Date" },
      { key: "sthaniya", title: "Sthaniya" },
      { key: "vehicleNumber", title: "Vehicle Number" },
      { key: "vehicleOwner", title: "Vehicle Owner" },
      { key: "contactNumber", title: "Contact Number" },
      { key: "vehicleType", title: "Vehicle Type" },
      { key: "reason", title: "Reason" },
    ],
    statusOptions: [
      { label: "Rejected", value: "REJECTED" },
      { label: "Declined", value: "DECLINED" },
    ],
  },
  "edit-request-vehicle-report": {
    title: "Edit Request Vehicle Report",
    subtitle: "Pending vehicle number and compliance modification requests",
    exportName: "edit_request_vehicle_report",
    columns: [
      { key: "requestDate", title: "Request Date" },
      { key: "sthaniya", title: "Sthaniya" },
      { key: "errorVehicleNumber", title: "Error Vehicle Number" },
      { key: "requestVehicleNumber", title: "Request Vehicle Number" },
      { key: "vehicleOwner", title: "Vehicle Owner" },
      { key: "remarks", title: "Remarks" },
      { key: "vehicleType", title: "Vehicle Type" },
    ],
    statusOptions: [
      { label: "Edit Requested", value: "EDIT_REQUESTED" },
      { label: "Pending", value: "PENDING" },
    ],
  },
  "shipment-tracking-report": {
    title: "Shipment Tracking Report",
    subtitle: "Consignor order-to-trip corridor milestones, weights, and live statuses",
    exportName: "shipment_tracking_report",
    columns: [
      { key: "orderNo", title: "Order No." },
      { key: "requestNumber", title: "Request Number" },
      { key: "pickupPoint", title: "Pickup Point" },
      { key: "pickupDateTime", title: "Pickup Date & Time" },
      { key: "dropPoint", title: "Drop Point" },
      { key: "vehicleType", title: "Vehicle Type" },
      { key: "vehicleNumber", title: "Vehicle Number" },
      { key: "driverName", title: "Driver Name" },
      { key: "driverContactNumber", title: "Driver Contact Number" },
      { key: "material", title: "Material" },
      { key: "currentStatus", title: "Current Status" },
      { key: "lastStatusUpdate", title: "Last Status Update" },
      { key: "distanceCovered", title: "Distance Covered" },
      { key: "distanceRemaining", title: "Distance Remaining" },
      { key: "estimatedDeliveryDate", title: "Estimated Delivery Date" },
      { key: "remarks", title: "Remarks" },
    ],
    statusOptions: [
      { label: "In Progress", value: "IN_PROGRESS" },
      { label: "Completed", value: "COMPLETED" },
    ],
  },
  "shipment-dispatch": {
    title: "Shipment Dispatch Report",
    subtitle: "Pickup/drop corridors, distance covered, speed, and estimated arrival (AD & BS)",
    exportName: "shipment_dispatch_report",
    columns: [
      { key: "pickupLocation", title: "Pickup Location" },
      { key: "dropLocation", title: "Drop Location" },
      { key: "distanceCovered", title: "Distance Covered (kms)" },
      { key: "speed", title: "Speed" },
      { key: "estimatedArrival", title: "Estimated Arrival" },
      { key: "orderNumber", title: "Order Number" },
      { key: "requestNumber", title: "Request Number" },
      { key: "vehicleType", title: "Vehicle Type" },
      { key: "vehicleNumber", title: "Vehicle Number" },
      { key: "driver", title: "Driver" },
    ],
    statusOptions: [
      { label: "En Route", value: "EN_ROUTE" },
      { label: "Completed", value: "COMPLETED" },
    ],
  },
};

function formatAddress(addrObj: unknown): string {
  if (!addrObj || typeof addrObj !== "object") return "N/A";
  const a = addrObj as Record<string, unknown>;
  const parts = [a.streetAddress, a.localLevel, a.municipality, a.district, a.state]
    .filter((x): x is string => typeof x === "string" && x.trim().length > 0);
  return parts.length > 0 ? parts.join(", ") : "N/A";
}

function formatExpiryWithDays(dateStr?: string | null): string {
  if (!dateStr) return "—";
  const clean = formatDateOnly(dateStr);
  const diffDays = dayjs(dateStr).startOf("day").diff(dayjs().startOf("day"), "day");
  if (!Number.isFinite(diffDays)) return clean;
  return diffDays >= 0 ? `${clean} (${diffDays} days left)` : `${clean} (Expired)`;
}

export function StandardReportView({ kind }: { kind: StandardReportKind }) {
  const router = useRouter();
  const meta = REPORT_META[kind];
  const [rows, setRows] = useState<GenericReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<ReportFilterState>({
    fromDate: null,
    toDate: null,
  });
  const [detailRow, setDetailRow] = useState<GenericReportRow | null>(null);

  const fetchReport = useCallback(async () => {
    try {
      let built: GenericReportRow[] = [];

      if (kind === "vehicle-owner-report") {
        const res = await bffProxy<unknown>("auth/vehicle-owners", {
          query: { page: 1, limit: 50, searchFrom: "report", vehicleCount: false, countBids: false },
        });
        const list = unwrapList<Record<string, unknown>>(res.data, ["vehicleOwners", "items", "data"]);
        built = list.map((o, idx) => {
          const nestedUser = (o.userId && typeof o.userId === "object" ? o.userId : o) as Record<
            string,
            unknown
          >;
          const company = (nestedUser.company && typeof nestedUser.company === "object"
            ? nestedUser.company
            : {}) as Record<string, unknown>;
          const fullName =
            [nestedUser.firstName, nestedUser.middleName, nestedUser.lastName]
              .filter(Boolean)
              .join(" ") ||
            String(o.fullName ?? "NA");
          const name = String(company.companyName ?? o.companyName ?? fullName);
          const address =
            typeof o.address === "string" && o.address.trim()
              ? o.address
              : formatAddress(o.userAddress ?? nestedUser.address);
          const contactNumber = String(nestedUser.contactNumber ?? o.contactNumber ?? "—");
          const accStatus = String(nestedUser.accountStatus ?? o.status ?? "").toUpperCase();
          const loginStatus =
            accStatus === "ACTIVE" || accStatus === "REGISTERED"
              ? "Logged In"
              : "Not Logged In";
          return {
            id: String(o.vehicleOwnerId ?? idx + 1),
            dateIso: String(o.updated_at ?? o.createdAt ?? ""),
            status: loginStatus,
            searchable: `${name} ${address} ${contactNumber} ${loginStatus}`.toLowerCase(),
            fields: {
              name,
              address,
              contactNumber,
              source: String(o.source ?? "Self"),
              loginStatus,
            },
          };
        });
      } else if (kind === "driver-report" || kind === "driver-reports") {
        const res = await bffProxy<unknown>("users/drivers", {
          query: {
            page: 1,
            limit: 50,
            searchFrom: kind === "driver-reports" ? "driverReport" : "report",
          },
        });
        const list = unwrapList<Record<string, unknown>>(res.data, ["drivers", "items", "data"]);
        built = list.map((d, idx) => {
          const userObj = (d.user && typeof d.user === "object" ? d.user : d) as Record<
            string,
            unknown
          >;
          const driverName =
            String(
              d.fullName ??
                ([userObj.firstName, userObj.middleName, userObj.lastName]
                  .filter(Boolean)
                  .join(" ") ||
                  "N/A")
            );
          const address =
            typeof d.address === "string" && d.address.trim()
              ? d.address
              : formatAddress(d.userAddress);
          const ownerUser = (d.vehicleOwner &&
          typeof d.vehicleOwner === "object" &&
          (d.vehicleOwner as Record<string, unknown>).userId &&
          typeof (d.vehicleOwner as Record<string, unknown>).userId === "object"
            ? (d.vehicleOwner as Record<string, unknown>).userId
            : {}) as Record<string, unknown>;
          const ownerCompany = (ownerUser.company && typeof ownerUser.company === "object"
            ? ownerUser.company
            : {}) as Record<string, unknown>;
          const vehicleOwnerName = String(
            d.vehicleOwnerName ??
              ownerCompany.companyName ??
              ([ownerUser.firstName, ownerUser.middleName, ownerUser.lastName]
                .filter(Boolean)
                .join(" ") ||
                "N/A")
          );
          const contactNumber = String(userObj.contactNumber ?? d.contactNumber ?? "—");
          const accStatus = String(userObj.accountStatus ?? d.status ?? "").toUpperCase();
          const loginStatus =
            accStatus === "ACTIVE" || accStatus === "REGISTERED"
              ? "Logged In"
              : "Not Logged In";
          const licenseNumber = String(d.licenseNumber ?? d.license_number ?? "—");
          const assignedVehicle = String(
            d.assignedVehicleNumber ?? d.assignedVehicle ?? "Not Assigned"
          );
          const fields: Record<string, string | number> =
            kind === "driver-reports"
              ? {
                  driverName,
                  contactNumber,
                  address,
                  licenseNumber,
                  assignedVehicle,
                }
              : {
                  driverName,
                  address,
                  vehicleOwnerName,
                  contactNumber,
                  loginStatus,
                };
          return {
            id: String(d.driverId ?? d.driver_id ?? idx + 1),
            dateIso: String(d.updated_at ?? d.createdAt ?? ""),
            status: kind === "driver-report" ? loginStatus : String(d.status ?? "ACTIVE"),
            searchable: `${driverName} ${address} ${vehicleOwnerName} ${contactNumber} ${licenseNumber} ${assignedVehicle}`.toLowerCase(),
            fields,
          };
        });
      } else if (
        kind === "vehicle-report" ||
        kind === "declined-vehicle-report" ||
        kind === "edit-request-vehicle-report"
      ) {
        const res = await bffProxy<unknown>(
          kind === "declined-vehicle-report" ? "vehicle/rejected-data" : "vehicle",
          { query: { page: 1, limit: 50, searchFrom: "report" } }
        );
        const list = unwrapList<unknown>(res.data, ["vehicles", "items", "data"]);
        const normalized = list.map((raw) => ({
          dto: normalizeVehicle(raw),
          raw: (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>,
        }));
        const filteredSubset =
          kind === "edit-request-vehicle-report"
            ? normalized.filter((v) => v.dto.approvalStatus !== "APPROVED")
            : normalized;
        const source = filteredSubset.length > 0 ? filteredSubset : normalized;

        built = source.map(({ dto, raw }): GenericReportRow => {
          const owners = Array.isArray(raw.vehicleOwner) ? raw.vehicleOwner : [];
          const ben = owners.find(
            (x) => x && typeof x === "object" && (x as Record<string, unknown>).ownerType === "BENEFICIARY"
          ) as Record<string, unknown> | undefined;
          const contactNumber = String(
            ben?.contactNumber ?? raw.contactNumber ?? "—"
          );
          const ownerName = String(ben?.ownerName ?? dto.vehicleOwnerName ?? "—");
          const sthaniyaList = Array.isArray(raw.sthaniyaList) ? raw.sthaniyaList : [];
          const sthaniya =
            sthaniyaList.length > 0
              ? sthaniyaList.join(", ")
              : String(raw.sthaniya ?? "Kathmandu Metropolitan");

          if (kind === "declined-vehicle-report") {
            const fields: Record<string, string | number> = {
              rejectDate: formatDateOnly(dto.createdAt),
              sthaniya,
              vehicleNumber: dto.vehicleNumber,
              vehicleOwner: ownerName,
              contactNumber,
              vehicleType: dto.vehicleTypeName ?? "—",
              reason: String(raw.rejectReason ?? raw.reason ?? "Compliance verification mismatch"),
            };
            return {
              id: String(dto.vehicleId),
              dateIso: dto.createdAt,
              status: dto.approvalStatus || "REJECTED",
              searchable: `${dto.vehicleNumber} ${ownerName} ${contactNumber} ${dto.vehicleTypeName ?? ""}`.toLowerCase(),
              fields,
            };
          }
          if (kind === "edit-request-vehicle-report") {
            const fields: Record<string, string | number> = {
              requestDate: formatDateOnly(dto.createdAt),
              sthaniya,
              errorVehicleNumber: dto.vehicleNumber,
              requestVehicleNumber: String(raw.requestVehicleNumber ?? dto.vehicleNumber),
              vehicleOwner: ownerName,
              remarks: String(raw.remarks ?? "Plate update requested"),
              vehicleType: dto.vehicleTypeName ?? "—",
            };
            return {
              id: String(dto.vehicleId),
              dateIso: dto.createdAt,
              status: dto.approvalStatus || "EDIT_REQUESTED",
              searchable: `${dto.vehicleNumber} ${ownerName} ${dto.vehicleTypeName ?? ""}`.toLowerCase(),
              fields,
            };
          }
          const fields: Record<string, string | number> = {
            vehicleNumber: dto.vehicleNumber,
            vehicleType: dto.vehicleTypeName ?? "—",
            vehicleOwner: ownerName,
            contactNumber,
            vehicleDriver: dto.driverName ?? "NA",
            status: String(raw.vehicleStatus ?? dto.status ?? "PARK"),
          };
          return {
            id: String(dto.vehicleId),
            dateIso: dto.createdAt,
            status: String(raw.vehicleStatus ?? dto.status ?? dto.approvalStatus ?? "ACTIVE"),
            searchable: `${dto.vehicleNumber} ${dto.vehicleTypeName ?? ""} ${ownerName} ${contactNumber} ${dto.driverName ?? ""}`.toLowerCase(),
            fields,
          };
        });
      } else if (kind === "expiry-report") {
        const res = await bffProxy<unknown>("vehicle", {
          query: { page: 1, limit: 50, searchFrom: "expiryReport" },
        });
        const list = unwrapList<unknown>(res.data, ["vehicles", "items", "data"]).map(
          normalizeVehicle
        );
        built = list.map((v) => ({
          id: String(v.vehicleId),
          dateIso: v.insuranceExpiry ?? v.createdAt,
          status: v.insuranceExpiry ? "ACTIVE" : "WARNING",
          searchable: `${v.vehicleNumber} ${v.vehicleTypeName ?? ""}`.toLowerCase(),
          fields: {
            vehicleNumber: v.vehicleNumber,
            vehicleType: v.vehicleTypeName ?? "—",
            bluebookExpiry: formatExpiryWithDays(v.blueBookExpiry),
            insuranceExpiry: formatExpiryWithDays(v.insuranceExpiry),
            routePermitExpiry: formatExpiryWithDays(v.routePermitExpiry),
            checkPassExpiry: formatExpiryWithDays(v.fitnessExpiry),
          },
        }));
      } else if (kind === "vehicle-history") {
        const res = await bffProxy<unknown>("vehicle/vehicle-log-history/v2", {
          query: { page: 1, limit: 50 },
        });
        const list = unwrapList<Record<string, unknown>>(res.data, [
          "vehicleLogHistory",
          "items",
          "data",
        ]);
        built = list.map((item, idx) => {
          const fromObj =
            item.locationFrom && typeof item.locationFrom === "object"
              ? (item.locationFrom as Record<string, unknown>)
              : null;
          const toObj =
            item.locationTo && typeof item.locationTo === "object"
              ? (item.locationTo as Record<string, unknown>)
              : null;
          const startDestination = String(
            fromObj?.location ?? item.startDestination ?? "N/A"
          );
          const endDestination = String(
            toObj?.location ?? item.endDestination ?? "N/A"
          );
          const vehicle = String(item.vehicleNumber ?? "N/A");
          const vehicleDriver = String(item.driverName ?? "N/A");
          const dateVal = String(item.entryDate ?? item.date ?? item.createdAt ?? "");
          return {
            id: String(item.id ?? item.tripId ?? idx + 1),
            dateIso: dateVal,
            searchable: `${dateVal} ${vehicle} ${startDestination} ${endDestination} ${vehicleDriver}`.toLowerCase(),
            fields: {
              date: formatDateOnly(dateVal),
              vehicle,
              startDestination,
              endDestination,
              durationHrs: Number(item.traveledTime ?? item.durationHrs ?? 0) || "N/A",
              distanceKm: Number(item.distanceCovered ?? item.distanceKm ?? 0) || "N/A",
              vehicleDriver,
            },
          };
        });
      } else if (kind === "GPS-report") {
        const [vehRes, locRes] = await Promise.all([
          bffProxy<unknown>("vehicle", {
            query: { page: 1, limit: 50, searchFrom: "gpsReport" },
          }),
          bffProxy<unknown>("vehicle/vehicle-locations"),
        ]);
        const vehs = unwrapList<unknown>(vehRes.data, ["vehicles", "items", "data"]).map(
          normalizeVehicle
        );
        const locs = unwrapList<unknown>(locRes.data, ["locations", "items", "data"]).map(
          normalizeVehicleLocation
        );
        built = vehs.map((v) => {
          const gps = locs.find((l) => l.vehicleId === v.vehicleId);
          const trackingEnabled = gps ? "Yes" : "No";
          return {
            id: String(v.vehicleId),
            dateIso: gps?.lastUpdated ?? v.createdAt,
            status: gps?.status ?? v.status,
            searchable: `${v.vehicleNumber} ${v.vehicleTypeName ?? ""} ${v.driverName ?? ""}`.toLowerCase(),
            fields: {
              vehicleNumber: v.vehicleNumber,
              vehicleType: v.vehicleTypeName ?? "N/A",
              vehicleStatus: gps?.status ?? v.status,
              driverDevice: gps ? `GPS-${v.vehicleId}` : "N/A",
              driverName: gps?.driverName ?? v.driverName ?? "N/A",
              driverContactNumber: gps?.driverContact ?? "N/A",
              trackingEnabled,
            },
          };
        });
      } else if (kind === "trip-report") {
        const res = await bffProxy<unknown>("trip/v2", {
          query: { page: 1, limit: 50, allTrips: true, searchFrom: "tripReport" },
        });
        const list = unwrapList<Record<string, unknown>>(res.data, ["trips", "items", "data"]);
        built = list.map((t, idx) => {
          const tripId = Number(t.tripId ?? idx + 1);
          const fromObj =
            t.locationFrom && typeof t.locationFrom === "object"
              ? (t.locationFrom as Record<string, unknown>)
              : null;
          const toObj =
            t.locationTo && typeof t.locationTo === "object"
              ? (t.locationTo as Record<string, unknown>)
              : null;
          const vehicleObj =
            t.vehicle && typeof t.vehicle === "object"
              ? (t.vehicle as Record<string, unknown>)
              : null;
          const driverObj =
            vehicleObj?.driver && typeof vehicleObj.driver === "object"
              ? (vehicleObj.driver as Record<string, unknown>)
              : null;
          const tripNo = String(t.tripNumber ?? t.tripCode ?? `TRP-${tripId}`);
          const vehicleNo = String(t.vehicleNumber ?? vehicleObj?.vehicleNumber ?? "-");
          const vehicleType = String(
            (vehicleObj?.vehicleType as Record<string, unknown> | undefined)?.typeName ??
              t.vehicleTypeName ??
              "-"
          );
          const vehicleDriver = driverObj
            ? [driverObj.firstName, driverObj.middleName, driverObj.lastName]
                .filter(Boolean)
                .join(" ")
            : String(t.driverName ?? "Not Assigned");
          const startDestination = String(
            fromObj?.location ?? t.pickupLocation ?? "-"
          );
          const endDestination = String(toObj?.location ?? t.deliveryLocation ?? "-");
          const dateVal = String(t.entryDate ?? t.scheduledDate ?? t.createdAt ?? "");
          return {
            id: String(tripId),
            tripId,
            dateIso: dateVal,
            status: String(t.tripStatus ?? t.status ?? "CREATED").toUpperCase(),
            searchable: `${tripNo} ${vehicleNo} ${vehicleDriver} ${startDestination} ${endDestination}`.toLowerCase(),
            fields: {
              date: formatDateOnly(dateVal),
              tripNo,
              vehicleNo,
              vehicleType,
              vehicleDriver,
              startDestination,
              endDestination,
              transportCompany: String(t.transportCompany ?? "-"),
              material: String(t.material ?? "-"),
            },
          };
        });
      } else if (kind === "shipment-tracking-report") {
        const res = await bffProxy<unknown>("order/shipper/report/v2", {
          query: { page: 1, limit: 50 },
        });
        const list = unwrapList<Record<string, unknown>>(res.data, ["orders", "items", "data"]);
        built = list.map((o, idx) => {
          const orderNo = String(o.orderNumber ?? o.orderCode ?? `ORD-${idx + 1}`);
          const pickupObj = (o.pickupPoint && typeof o.pickupPoint === "object"
            ? o.pickupPoint
            : {}) as Record<string, unknown>;
          const dropObj = (o.dropPoint && typeof o.dropPoint === "object"
            ? o.dropPoint
            : {}) as Record<string, unknown>;
          const pickupPoint = String(
            pickupObj.municipality ?? o.pickupLocation ?? "—"
          );
          const dropPoint = String(
            dropObj.municipality ?? o.deliveryLocation ?? "—"
          );
          const pickupDate = String(o.pickupDate ?? o.createdAt ?? "");
          const estDate = String(o.estimatedTimeOfArrival ?? o.deliveryDate ?? "");
          const driverObj = (o.driver && typeof o.driver === "object"
            ? o.driver
            : {}) as Record<string, unknown>;
          return {
            id: String(o.orderId ?? idx + 1),
            dateIso: pickupDate,
            status: String(o.currentStatus ?? o.status ?? "IN_PROGRESS").toUpperCase(),
            searchable: `${orderNo} ${pickupPoint} ${dropPoint} ${String(o.vehicleNumber ?? "")}`.toLowerCase(),
            fields: {
              orderNo,
              requestNumber: String(o.requestNumber ?? "—"),
              pickupPoint,
              pickupDateTime: pickupDate
                ? `${formatDateOnly(pickupDate)} (${convertAdToBs(pickupDate)})`
                : "—",
              dropPoint,
              vehicleType: String(
                (o.vehicleType as Record<string, unknown> | undefined)?.typeName ?? "—"
              ),
              vehicleNumber: String(o.vehicleNumber ?? "—"),
              driverName: String(
                o.driverName ??
                  ([driverObj.firstName, driverObj.lastName].filter(Boolean).join(" ") || "—")
              ),
              driverContactNumber: String(
                o.driverContactNumber ?? driverObj.contactNumber ?? "—"
              ),
              material: String(o.material ?? "Freight Cargo"),
              currentStatus: String(o.currentStatus ?? o.status ?? "IN_PROGRESS"),
              lastStatusUpdate: formatDateOnly(String(o.lastStatusUpdate ?? o.createdAt ?? "")),
              distanceCovered: String(o.distanceCovered ?? 0),
              distanceRemaining: String(o.distanceRemaining ?? 0),
              estimatedDeliveryDate: estDate
                ? `${formatDateOnly(estDate)} (${convertAdToBs(estDate)})`
                : "—",
              remarks: String(o.remarks ?? "-"),
            },
          };
        });
      } else if (kind === "shipment-dispatch") {
        const res = await bffProxy<unknown>("order/shipper/dispatch-report/v2", {
          query: { page: 1, limit: 50 },
        });
        const list = unwrapList<Record<string, unknown>>(res.data, ["dispatches", "items", "data"]);
        built = list.map((d, idx) => {
          const arrival = String(d.estimatedTimeArrival ?? d.deliveryDate ?? "");
          const pickupLocation = String(d.pickupAddress ?? d.pickupLocation ?? "—");
          const dropLocation = String(d.dropAddress ?? d.deliveryLocation ?? "—");
          return {
            id: String(d.orderId ?? idx + 1),
            dateIso: String(d.pickupDate ?? d.createdAt ?? ""),
            status: String(d.status ?? "EN_ROUTE").toUpperCase(),
            searchable: `${pickupLocation} ${dropLocation} ${String(d.orderNumber ?? "")} ${String(d.vehicleNumber ?? "")}`.toLowerCase(),
            fields: {
              pickupLocation,
              dropLocation,
              distanceCovered: Number(d.distanceCoveredBy ?? 0),
              speed: String(d.speed ?? "0 km/h"),
              estimatedArrival: arrival
                ? `${formatDateOnly(arrival)} (${convertAdToBs(arrival)})`
                : "N/A",
              orderNumber: String(d.orderNumber ?? "—"),
              requestNumber: String(d.requestNumber ?? "—"),
              vehicleType: String(d.vehicleType ?? "—"),
              vehicleNumber: String(d.vehicleNumber ?? "—"),
              driver: String(d.driver ?? "—"),
            },
          };
        });
      }

      setRows(built);
    } finally {
      setLoading(false);
    }
  }, [kind]);

  useEffect(() => {
    void fetchReport();
  }, [fetchReport]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filters.status && r.status !== filters.status) return false;
      if (filters.fromDate && r.dateIso) {
        if (dayjs(r.dateIso).isBefore(dayjs(filters.fromDate), "day")) return false;
      }
      if (filters.toDate && r.dateIso) {
        if (dayjs(r.dateIso).isAfter(dayjs(filters.toDate), "day")) return false;
      }
      if (!q) return true;
      return r.searchable.includes(q);
    });
  }, [rows, search, filters]);

  const columns: ColumnsType<GenericReportRow> = useMemo(() => {
    const cols: ColumnsType<GenericReportRow> = meta.columns.map((c) => ({
      title: c.title,
      key: c.key,
      render: (_, r) => {
        const val = r.fields[c.key];
        if (c.key === "trackingEnabled") {
          return <Tag color={val === "Yes" ? "success" : "default"}>{String(val)}</Tag>;
        }
        if (c.key === "status" || c.key === "currentStatus") {
          return <StatusTag status={String(val ?? "")} />;
        }
        return String(val ?? "—");
      },
    }));

    if (kind === "trip-report" || kind === "shipment-tracking-report") {
      cols.push({
        title: "Action",
        key: "action",
        width: 100,
        render: (_, r) => (
          <Button
            type="link"
            size="small"
            icon={<EyeOutlined />}
            onClick={() => {
              if (kind === "trip-report" && r.tripId) {
                router.push(`/trip/details/${r.tripId}`);
              } else {
                setDetailRow(r);
              }
            }}
          >
            View
          </Button>
        ),
      });
    }

    return cols;
  }, [meta.columns, kind, router]);

  return (
    <>
      <ReportTableShell<GenericReportRow>
        title={meta.title}
        subtitle={meta.subtitle}
        exportFileName={meta.exportName}
        rowKey="id"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        scrollX={meta.columns.length > 7 ? 1400 : 1000}
        searchValue={search}
        onSearchChange={setSearch}
        onRefresh={() => {
          setLoading(true);
          void fetchReport();
        }}
        statusOptions={meta.statusOptions}
        filters={filters}
        onFiltersChange={setFilters}
        mapExportRow={(r, idx) => {
          const out: Record<string, unknown> = { "S.N.": idx + 1 };
          for (const col of meta.columns) {
            out[col.title] = r.fields[col.key] ?? "—";
          }
          return out;
        }}
      />

      <Modal
        open={Boolean(detailRow)}
        title={`${meta.title} — Details`}
        onCancel={() => setDetailRow(null)}
        footer={[
          <Button key="close" type="primary" onClick={() => setDetailRow(null)}>
            Close
          </Button>,
        ]}
      >
        {detailRow && (
          <Descriptions bordered column={1} size="small">
            {meta.columns.map((c) => (
              <Descriptions.Item key={c.key} label={c.title}>
                {String(detailRow.fields[c.key] ?? "—")}
              </Descriptions.Item>
            ))}
          </Descriptions>
        )}
      </Modal>
    </>
  );
}

export default StandardReportView;
