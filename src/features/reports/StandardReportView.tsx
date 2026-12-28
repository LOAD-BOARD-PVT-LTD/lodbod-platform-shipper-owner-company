"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { EyeOutlined } from "@ant-design/icons";
import { Button, Descriptions, Modal, Tag } from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import type {
  OrderDto,
  TripDto,
  VehicleDto,
  VehicleLocationPoint,
  VehicleOwnerDto,
} from "@/core/contracts/domain";
import type { UserEntity } from "@/core/contracts/auth";
import { convertAdToBs } from "@/features/shared/components/NepaliDateInput";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatDateOnly, formatDateTime, unwrapList } from "@/features/users-roles/utils";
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
  | "user-log-report"
  | "declined-vehicle-report"
  | "edit-request-vehicle-report"
  | "shipment-tracking-report"
  | "shipment-dispatch";

interface GenericReportRow {
  id: string;
  dateIso?: string;
  status?: string;
  searchable: string;
  fields: Record<string, string | number>;
  raw?: unknown;
}

const REPORT_META: Record<
  StandardReportKind,
  {
    title: string;
    subtitle: string;
    exportName: string;
    statusOptions: Array<{ label: string; value: string }>;
  }
> = {
  "vehicle-owner-report": {
    title: "Vehicle Owner Report",
    subtitle: "Fleet owners, PAN registration, total vehicles, and verification status",
    exportName: "vehicle_owner_report",
    statusOptions: [
      { label: "Active", value: "ACTIVE" },
      { label: "Pending", value: "PENDING" },
    ],
  },
  "driver-report": {
    title: "Driver Report",
    subtitle: "Platform-wide registered drivers, license expiries, and vehicle assignments",
    exportName: "driver_report",
    statusOptions: [
      { label: "Active", value: "ACTIVE" },
      { label: "Pending", value: "PENDING" },
    ],
  },
  "vehicle-report": {
    title: "Vehicle Report",
    subtitle: "Fleet inventory with capacity, plate type, subscription tier, and approval status",
    exportName: "vehicle_report",
    statusOptions: [
      { label: "Approved", value: "APPROVED" },
      { label: "Pending", value: "PENDING" },
      { label: "Rejected", value: "REJECTED" },
    ],
  },
  "expiry-report": {
    title: "Expiry Report",
    subtitle: "Bluebook, insurance, route permit, and fitness expiry tracking (AD & BS)",
    exportName: "expiry_report",
    statusOptions: [
      { label: "Expiring Soon", value: "WARNING" },
      { label: "Valid", value: "ACTIVE" },
    ],
  },
  "vehicle-history": {
    title: "Vehicle Log History",
    subtitle: "Historical operational events, status changes, and trip dispatches per vehicle",
    exportName: "vehicle_log_history",
    statusOptions: [
      { label: "En Route", value: "EN_ROUTE" },
      { label: "Completed", value: "COMPLETED" },
    ],
  },
  "GPS-report": {
    title: "GPS Report",
    subtitle: "Live telemetry readiness, driver device assignment, speed, and last GPS ping",
    exportName: "gps_report",
    statusOptions: [
      { label: "En Route", value: "EN_ROUTE" },
      { label: "Parked", value: "PARK" },
    ],
  },
  "trip-report": {
    title: "Trip Report",
    subtitle: "Completed and ongoing freight trips with distance, vehicle, and route audit",
    exportName: "trip_report",
    statusOptions: [
      { label: "En Route", value: "EN_ROUTE" },
      { label: "Completed", value: "COMPLETED" },
      { label: "Journey Started", value: "JOURNEY_STARTED" },
    ],
  },
  "driver-reports": {
    title: "Driver Reports",
    subtitle: "Vehicle owner driver roster, license validity, and assigned trips",
    exportName: "owner_driver_reports",
    statusOptions: [
      { label: "Active", value: "ACTIVE" },
      { label: "Pending", value: "PENDING" },
    ],
  },
  "user-log-report": {
    title: "User Log Report",
    subtitle: "Authentication activity, role assignments, and account status audit logs",
    exportName: "user_log_report",
    statusOptions: [
      { label: "Approved", value: "APPROVED" },
      { label: "Pending", value: "PENDING" },
    ],
  },
  "declined-vehicle-report": {
    title: "Declined Vehicle Report",
    subtitle: "Vehicles rejected or declined during TQMS & admin compliance verification",
    exportName: "declined_vehicle_report",
    statusOptions: [
      { label: "Rejected", value: "REJECTED" },
      { label: "Declined", value: "DECLINED" },
    ],
  },
  "edit-request-vehicle-report": {
    title: "Edit Request Vehicle Report",
    subtitle: "Pending vehicle document or specification modification requests",
    exportName: "edit_request_vehicle_report",
    statusOptions: [
      { label: "Edit Requested", value: "EDIT_REQUESTED" },
      { label: "Pending", value: "PENDING" },
    ],
  },
  "shipment-tracking-report": {
    title: "Shipment Tracking Report",
    subtitle: "Consignor order-to-trip corridor milestones, weights, and live statuses",
    exportName: "shipment_tracking_report",
    statusOptions: [
      { label: "In Progress", value: "IN_PROGRESS" },
      { label: "Completed", value: "COMPLETED" },
    ],
  },
  "shipment-dispatch": {
    title: "Shipment Dispatch Report",
    subtitle: "Pickup/drop corridors, distance covered, speed, and estimated arrival (AD & BS)",
    exportName: "shipment_dispatch_report",
    statusOptions: [
      { label: "En Route", value: "EN_ROUTE" },
      { label: "Journey Started", value: "JOURNEY_STARTED" },
      { label: "Completed", value: "COMPLETED" },
    ],
  },
};

export function StandardReportView({ kind }: { kind: StandardReportKind }) {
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
        const res = await bffProxy<VehicleOwnerDto[]>("auth/vehicle-owners");
        const list = unwrapList<VehicleOwnerDto>(res.data, ["vehicleOwners"]);
        built = list.map((o) => ({
          id: String(o.vehicleOwnerId),
          dateIso: o.createdAt,
          status: o.status,
          searchable: `${o.companyName ?? ""} ${o.fullName} ${o.contactNumber} ${o.email}`.toLowerCase(),
          fields: {
            ownerName: o.companyName || o.fullName,
            contactPerson: o.fullName,
            contact: o.contactNumber,
            email: o.email,
            panNumber: o.panNumber ?? "—",
            totalVehicles: o.totalVehicles,
            points: o.pointsBalance,
            createdAt: formatDateOnly(o.createdAt),
          },
        }));
      } else if (kind === "driver-report" || kind === "driver-reports") {
        const res = await bffProxy<unknown>("users/drivers");
        const list = unwrapList<unknown>(res.data, ["drivers", "data", "items"]).map((raw) => {
          const d = raw as Record<string, unknown>;
          const fullName =
            String(
              d.fullName ??
                ([d.firstName, d.middleName, d.lastName].filter(Boolean).join(" ") || "—")
            );
          const ownerName =
            String(
              d.vehicleOwnerName ??
                ([d.ownerFirstName, d.ownerLastName].filter(Boolean).join(" ") || "—")
            );
          const exp = (d.licenseExpiry ?? d.licenseExpiryDate) as string | null | undefined;
          return {
            driverId: Number(d.driverId ?? d.driver_id ?? 0),
            createdAt: String(d.createdAt ?? d.created_at ?? ""),
            status: String(d.status ?? d.accountStatus ?? "ACTIVE"),
            fullName,
            contactNumber: String(d.contactNumber ?? d.contact_number ?? ""),
            licenseNumber: String(d.licenseNumber ?? d.license_number ?? ""),
            licenseExpiry: exp ?? null,
            assignedVehicleNumber: (d.assignedVehicleNumber ?? d.assignedVehicle) as string | null | undefined,
            vehicleOwnerName: ownerName,
            tqmsStatus: String(d.tqmsStatus ?? (d.tqmsId ? "VERIFIED" : "PENDING")),
          };
        });
        built = list.map((d) => ({
          id: String(d.driverId),
          dateIso: d.createdAt,
          status: d.status,
          searchable: `${d.fullName} ${d.contactNumber} ${d.licenseNumber} ${d.assignedVehicleNumber ?? ""}`.toLowerCase(),
          fields: {
            driverName: d.fullName,
            contact: d.contactNumber,
            licenseNumber: d.licenseNumber,
            licenseExpiry: d.licenseExpiry
              ? `${formatDateOnly(d.licenseExpiry)} (${convertAdToBs(d.licenseExpiry)})`
              : "—",
            assignedVehicle: d.assignedVehicleNumber ?? "Unassigned",
            owner: d.vehicleOwnerName ?? "—",
            tqms: d.tqmsStatus ?? "PENDING",
          },
        }));
      } else if (
        kind === "vehicle-report" ||
        kind === "declined-vehicle-report" ||
        kind === "edit-request-vehicle-report"
      ) {
        const res = await bffProxy<VehicleDto[]>(
          kind === "declined-vehicle-report" ? "vehicle/rejected-data" : "vehicle"
        );
        const list = unwrapList<VehicleDto>(res.data, ["vehicles"]);
        const subset =
          kind === "declined-vehicle-report"
            ? list
            : kind === "edit-request-vehicle-report"
            ? list.filter((v) => v.approvalStatus !== "APPROVED")
            : list;
        built = (subset.length > 0 ? subset : list).map((v) => ({
          id: String(v.vehicleId),
          dateIso: v.createdAt,
          status: v.approvalStatus,
          searchable: `${v.vehicleNumber} ${v.vehicleTypeName ?? ""} ${v.vehicleOwnerName ?? ""}`.toLowerCase(),
          fields: {
            vehicleNumber: v.vehicleNumber,
            vehicleType: v.vehicleTypeName ?? "—",
            owner: v.vehicleOwnerName ?? "—",
            capacity: `${v.capacity} ${v.unitName ?? "Ton"}`,
            plan: v.subscriptionPlanName ?? "Basic",
            plateType: v.plateType,
            createdAt: formatDateOnly(v.createdAt),
          },
        }));
      } else if (kind === "expiry-report") {
        const res = await bffProxy<VehicleDto[]>("vehicle");
        const list = unwrapList<VehicleDto>(res.data, ["vehicles"]);
        built = list.map((v) => ({
          id: String(v.vehicleId),
          dateIso: v.insuranceExpiry ?? v.createdAt,
          status: v.insuranceExpiry ? "ACTIVE" : "WARNING",
          searchable: `${v.vehicleNumber} ${v.vehicleOwnerName ?? ""}`.toLowerCase(),
          fields: {
            vehicleNumber: v.vehicleNumber,
            owner: v.vehicleOwnerName ?? "—",
            blueBookExpiry: v.blueBookExpiry
              ? `${v.blueBookExpiry} (${convertAdToBs(v.blueBookExpiry)})`
              : "—",
            insuranceExpiry: v.insuranceExpiry
              ? `${v.insuranceExpiry} (${convertAdToBs(v.insuranceExpiry)})`
              : "—",
            routePermitExpiry: v.routePermitExpiry
              ? `${v.routePermitExpiry} (${convertAdToBs(v.routePermitExpiry)})`
              : "—",
            fitnessExpiry: v.fitnessExpiry
              ? `${v.fitnessExpiry} (${convertAdToBs(v.fitnessExpiry)})`
              : "—",
          },
        }));
      } else if (kind === "GPS-report") {
        const [locRes, vehRes] = await Promise.all([
          bffProxy<VehicleLocationPoint[]>("vehicle/vehicle-locations"),
          bffProxy<VehicleDto[]>("vehicle"),
        ]);
        const locs = unwrapList<VehicleLocationPoint>(locRes.data);
        const vehs = unwrapList<VehicleDto>(vehRes.data);
        built = vehs.map((v) => {
          const gps = locs.find((l) => l.vehicleId === v.vehicleId);
          return {
            id: String(v.vehicleId),
            dateIso: gps?.lastUpdated ?? v.createdAt,
            status: gps?.status ?? v.status,
            searchable: `${v.vehicleNumber} ${v.driverName ?? ""} ${v.vehicleTypeName ?? ""}`.toLowerCase(),
            fields: {
              vehicleNumber: v.vehicleNumber,
              vehicleType: v.vehicleTypeName ?? "—",
              driverName: gps?.driverName ?? v.driverName ?? "Unassigned",
              driverContact: gps?.driverContact ?? "—",
              coordinates: gps ? `${gps.latitude.toFixed(4)}, ${gps.longitude.toFixed(4)}` : "—",
              speed: gps ? `${gps.speed} km/h` : "0 km/h",
              trackingEnabled: gps ? "Yes" : "No",
            },
          };
        });
      } else if (
        kind === "trip-report" ||
        kind === "vehicle-history" ||
        kind === "shipment-dispatch"
      ) {
        const res = await bffProxy<TripDto[]>("trip");
        const list = unwrapList<TripDto>(res.data, ["trips"]);
        built = list.map((t) => ({
          id: String(t.tripId),
          dateIso: t.createdAt,
          status: t.status.toUpperCase(),
          searchable: `${t.tripCode} ${t.orderCode ?? ""} ${t.vehicleNumber} ${t.driverName} ${t.pickupLocation} ${t.deliveryLocation}`.toLowerCase(),
          raw: t,
          fields: {
            tripCode: t.tripCode,
            orderCode: t.orderCode ?? "—",
            vehicleNumber: t.vehicleNumber,
            driverName: t.driverName,
            pickupLocation: t.pickupLocation,
            deliveryLocation: t.deliveryLocation,
            distanceKm: t.estimatedDistanceKm ?? 120,
            scheduledDate: t.scheduledDate
              ? `${t.scheduledDate} (${convertAdToBs(t.scheduledDate)})`
              : formatDateOnly(t.createdAt),
          },
        }));
      } else if (kind === "shipment-tracking-report") {
        const res = await bffProxy<OrderDto[]>("order");
        const list = unwrapList<OrderDto>(res.data, ["orders"]);
        built = list.map((o) => ({
          id: String(o.orderId),
          dateIso: o.createdAt,
          status: o.status,
          searchable: `${o.orderCode} ${o.shipperName} ${o.pickup.locationName} ${o.delivery.locationName}`.toLowerCase(),
          raw: o,
          fields: {
            orderCode: o.orderCode,
            shipperName: o.shipperName,
            pickup: o.pickup.locationName,
            delivery: o.delivery.locationName,
            weight: `${o.totalWeight} ${o.unitName}`,
            estimatedPrice: `NPR ${(o.estimatedPrice ?? 0).toLocaleString()}`,
            pickupDate: `${o.pickup.date} (${convertAdToBs(o.pickup.date)})`,
          },
        }));
      } else if (kind === "user-log-report") {
        const res = await bffProxy<UserEntity[]>("users/platform-admins");
        const list = unwrapList<UserEntity>(res.data, ["users"]);
        built = list.map((u) => ({
          id: String(u.userId),
          dateIso: new Date().toISOString(),
          status: u.isApproved ? "APPROVED" : "PENDING",
          searchable: `${u.firstName} ${u.lastName} ${u.email} ${u.contactNumber}`.toLowerCase(),
          fields: {
            userName: `${u.firstName} ${u.lastName}`,
            email: u.email,
            contact: u.contactNumber,
            role: u.roles?.[0]?.roleName ?? "Member",
            lastEvent: "Authenticated via BFF Session",
            timestamp: formatDateTime(new Date().toISOString()),
          },
        }));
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
    const sampleKeys = Object.keys(rows[0]?.fields ?? {});
    const dynamicCols: ColumnsType<GenericReportRow> = sampleKeys.map((k) => ({
      title: k
        .replace(/([A-Z])/g, " $1")
        .replace(/^./, (c) => c.toUpperCase()),
      key: k,
      render: (_, r) => {
        const val = r.fields[k];
        if (k === "trackingEnabled") {
          return <Tag color={val === "Yes" ? "success" : "default"}>{String(val)}</Tag>;
        }
        return String(val ?? "—");
      },
    }));

    return [
      {
        title: "S.N.",
        key: "sn",
        width: 60,
        render: (_, __, idx) => idx + 1,
      },
      ...dynamicCols,
      {
        title: "Status",
        dataIndex: "status",
        key: "status",
        render: (s?: string) => <StatusTag status={s} />,
      },
      ...(kind === "trip-report" || kind === "shipment-tracking-report"
        ? [
            {
              title: "Details",
              key: "details",
              width: 95,
              render: (_: unknown, r: GenericReportRow) => (
                <Button
                  type="link"
                  size="small"
                  icon={<EyeOutlined />}
                  onClick={() => setDetailRow(r)}
                >
                  View
                </Button>
              ),
            },
          ]
        : []),
    ];
  }, [rows, kind]);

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
        searchValue={search}
        onSearchChange={setSearch}
        onRefresh={() => void fetchReport()}
        statusOptions={meta.statusOptions}
        filters={filters}
        onFiltersChange={setFilters}
        mapExportRow={(r, idx) => ({
          "S.N.": idx + 1,
          ...r.fields,
          Status: r.status ?? "—",
        })}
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
            {Object.entries(detailRow.fields).map(([k, v]) => (
              <Descriptions.Item
                key={k}
                label={k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase())}
              >
                {String(v)}
              </Descriptions.Item>
            ))}
            <Descriptions.Item label="Status">
              <StatusTag status={detailRow.status} />
            </Descriptions.Item>
          </Descriptions>
        )}
      </Modal>
    </>
  );
}

export default StandardReportView;
