"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircleOutlined, CloseCircleOutlined } from "@ant-design/icons";
import { Badge, Popover, Space, Tag } from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  normalizeVehicle,
  normalizeVehicleLocation,
} from "@/features/fleet/api/fleetNormalizers";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "@/features/users-roles/utils";
import ReportTableShell, { type ReportFilterState } from "./ReportTableShell";

interface ChecklistRow {
  vehicleId: number;
  vehicleNumber: string;
  vehicleOwnerName: string;
  ownerLoggedIn: boolean;
  driverName: string;
  driverLoggedIn: boolean;
  gpsTracking: boolean;
  bluebook: boolean;
  insurance: boolean;
  routePermit: boolean;
  checkPass: boolean;
  approvalStatus: string;
  createdAt: string;
}

export function VehicleChecklistReportView() {
  const [rows, setRows] = useState<ChecklistRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<ReportFilterState>({
    fromDate: null,
    toDate: null,
  });

  const fetchChecklist = useCallback(async () => {
    try {
      const [vehRes, locRes] = await Promise.all([
        bffProxy<unknown>("vehicle"),
        bffProxy<unknown>("vehicle/vehicle-locations"),
      ]);
      const vehs = unwrapList<unknown>(vehRes.data, ["items", "vehicles", "data"]).map(
        normalizeVehicle
      );
      const locs = unwrapList<unknown>(locRes.data, ["items", "locations", "data"]).map(
        normalizeVehicleLocation
      );
      setRows(
        vehs.map((v) => {
          const gps = locs.some((l) => l.vehicleId === v.vehicleId);
          return {
            vehicleId: v.vehicleId,
            vehicleNumber: v.vehicleNumber,
            vehicleOwnerName: v.vehicleOwnerName ?? "—",
            ownerLoggedIn: v.approvalStatus === "APPROVED",
            driverName: v.driverName ?? "Unassigned",
            driverLoggedIn: Boolean(v.driverId && gps),
            gpsTracking: gps,
            bluebook: Boolean(v.blueBookExpiry),
            insurance: Boolean(v.insuranceExpiry),
            routePermit: Boolean(v.routePermitExpiry),
            checkPass: Boolean(v.fitnessExpiry),
            approvalStatus: v.approvalStatus,
            createdAt: v.createdAt,
          };
        })
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchChecklist();
  }, [fetchChecklist]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filters.status && r.approvalStatus !== filters.status) return false;
      if (!q) return true;
      return (
        r.vehicleNumber.toLowerCase().includes(q) ||
        r.vehicleOwnerName.toLowerCase().includes(q) ||
        r.driverName.toLowerCase().includes(q)
      );
    });
  }, [rows, search, filters]);

  const DocBadge = ({ ok }: { ok: boolean }) =>
    ok ? (
      <CheckCircleOutlined style={{ color: "#1a9c46" }} />
    ) : (
      <CloseCircleOutlined style={{ color: "#dd283d" }} />
    );

  const columns: ColumnsType<ChecklistRow> = [
    {
      title: "Vehicle Number",
      dataIndex: "vehicleNumber",
      key: "vehicleNumber",
      render: (num: string, r) => (
        <Space>
          <span style={{ fontWeight: 600 }}>{num}</span>
          {r.approvalStatus !== "APPROVED" && <Badge count="Pending" color="#faad14" />}
        </Space>
      ),
    },
    {
      title: "Vehicle Owner",
      key: "owner",
      render: (_, r) => (
        <Space>
          <span>{r.vehicleOwnerName}</span>
          <DocBadge ok={r.ownerLoggedIn} />
        </Space>
      ),
    },
    {
      title: "Document Checklist",
      key: "docs",
      render: (_, r) => {
        const items = [
          { label: "Bluebook", ok: r.bluebook },
          { label: "Insurance", ok: r.insurance },
          { label: "Route Permit", ok: r.routePermit },
          { label: "Check Pass", ok: r.checkPass },
        ];
        const passed = items.filter((i) => i.ok).length;
        return (
          <Popover
            title="Compliance Checklist"
            content={
              <Space direction="vertical" size={4}>
                {items.map((item) => (
                  <div
                    key={item.label}
                    style={{ display: "flex", justifyContent: "space-between", gap: 16 }}
                  >
                    <span>{item.label}</span>
                    <DocBadge ok={item.ok} />
                  </div>
                ))}
              </Space>
            }
          >
            <Tag color={passed === 4 ? "success" : "warning"} style={{ cursor: "pointer" }}>
              {passed}/4 Verified
            </Tag>
          </Popover>
        );
      },
    },
    {
      title: "Assigned Driver",
      key: "driver",
      render: (_, r) => (
        <Space>
          <span>{r.driverName}</span>
          <DocBadge ok={r.driverLoggedIn} />
        </Space>
      ),
    },
    {
      title: "Tracking Active",
      key: "tracking",
      render: (_, r) => (
        <Tag color={r.gpsTracking ? "success" : "default"}>
          {r.gpsTracking ? "YES" : "NO"}
        </Tag>
      ),
    },
  ];

  return (
    <ReportTableShell<ChecklistRow>
      title="Vehicle Checklist Report"
      subtitle="Verify Bluebook, Insurance, Route Permit, Check Pass, and active GPS telemetry"
      exportFileName="vehicle_checklist_report"
      rowKey="vehicleId"
      columns={columns}
      dataSource={filtered}
      loading={loading}
      searchValue={search}
      onSearchChange={setSearch}
      onRefresh={() => void fetchChecklist()}
      statusOptions={[
        { label: "Approved", value: "APPROVED" },
        { label: "Pending", value: "PENDING" },
        { label: "TQMS Pending", value: "TQMS_PENDING" },
      ]}
      filters={filters}
      onFiltersChange={setFilters}
      mapExportRow={(r, idx) => ({
        "S.N.": idx + 1,
        "Vehicle Number": r.vehicleNumber,
        "Vehicle Owner": r.vehicleOwnerName,
        Bluebook: r.bluebook ? "Yes" : "No",
        Insurance: r.insurance ? "Yes" : "No",
        "Route Permit": r.routePermit ? "Yes" : "No",
        "Check Pass": r.checkPass ? "Yes" : "No",
        Driver: r.driverName,
        "GPS Active": r.gpsTracking ? "Yes" : "No",
      })}
    />
  );
}

export default VehicleChecklistReportView;
