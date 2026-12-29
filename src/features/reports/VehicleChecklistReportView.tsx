"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircleOutlined, CloseCircleOutlined } from "@ant-design/icons";
import { Badge, Popover, Space, Tag } from "antd";
import type { ColumnsType } from "antd/es/table";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import ReportTableShell, { type ReportFilterState } from "./ReportTableShell";

interface ChecklistRow {
  vehicleId: number;
  vehicleNumber: string;
  vehicleOwnerName: string;
  ownerLoggedIn: boolean;
  contactNumber: string;
  sthaniya: string;
  gpsDetail: string;
  assignedDriver: string;
  driverLoggedIn: boolean;
  trackingDetails: string;
  bluebook: boolean;
  insurance: boolean;
  routePermit: boolean;
  checkPass: boolean;
  approvalStatus: string;
  isPendingOwner: boolean;
}

function normalizeChecklistRow(raw: unknown, idx: number): ChecklistRow {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const owners = Array.isArray(o.vehicleOwner) ? o.vehicleOwner : [];
  const beneficiaryOwner = owners.find(
    (item) =>
      item &&
      typeof item === "object" &&
      (item as Record<string, unknown>).ownerType === "BENEFICIARY"
  ) as Record<string, unknown> | undefined;
  const firstOwner = (beneficiaryOwner ??
    (owners[0] && typeof owners[0] === "object" ? owners[0] : {})) as Record<
    string,
    unknown
  >;
  const singleOwnerObj =
    !Array.isArray(o.vehicleOwner) && o.vehicleOwner && typeof o.vehicleOwner === "object"
      ? (o.vehicleOwner as Record<string, unknown>)
      : undefined;
  const vehicleOwnerName =
    String(
      firstOwner.ownerName ??
        firstOwner.name ??
        singleOwnerObj?.ownerName ??
        singleOwnerObj?.name ??
        (typeof o.vehicleOwner === "string" ? o.vehicleOwner : "")
    ).trim() || "N/A";
  const docObj = (o.vehicleDocument && typeof o.vehicleDocument === "object"
    ? o.vehicleDocument
    : {}) as Record<string, unknown>;
  const driverObj = (o.driver && typeof o.driver === "object" ? o.driver : {}) as Record<
    string,
    unknown
  >;
  const sthaniyaList = Array.isArray(o.sthaniyaList) ? o.sthaniyaList : [];

  const driverName =
    String(
      o.assignedDriver ??
        ([driverObj.firstName, driverObj.lastName].filter(Boolean).join(" ") || "N/A")
    );
  const gpsDetail = String(
    o.gpsDetail ?? driverObj.deviceIdentifier ?? "N/A"
  );
  const trackingDetails = String(
    o.trackingDetails ?? (gpsDetail !== "N/A" ? "YES" : "NO")
  );
  const docChecklistStr = String(o.documentChecklist ?? "").toLowerCase();

  return {
    vehicleId: Number(o.vehicleId ?? idx + 1),
    vehicleNumber: String(o.vehicleNumber ?? "—"),
    vehicleOwnerName,
    ownerLoggedIn: Boolean(
      firstOwner.isLogin ?? singleOwnerObj?.isLogin ?? o.ownerLoggedIn ?? true
    ),
    contactNumber: String(o.contactNumber ?? firstOwner.contactNumber ?? "N/A"),
    sthaniya:
      sthaniyaList.length > 0
        ? sthaniyaList.join(", ")
        : String(o.sthaniya ?? "N/A"),
    gpsDetail,
    assignedDriver: driverName,
    driverLoggedIn: Boolean(driverObj.isLogin ?? o.driverLoggedIn ?? (driverName !== "N/A" && driverName !== "Unassigned")),
    trackingDetails,
    bluebook: Boolean(docObj.bluebookDocument ?? docChecklistStr === "complete"),
    insurance: Boolean(
      (Array.isArray(docObj.insurance) && docObj.insurance.length > 0) ||
        docChecklistStr === "complete"
    ),
    routePermit: Boolean(
      (Array.isArray(docObj.routePermit) && docObj.routePermit.length > 0) ||
        docChecklistStr === "complete"
    ),
    checkPass: Boolean(docObj.checkPassDocument ?? docChecklistStr === "complete"),
    approvalStatus: String(o.approvalStatus ?? "APPROVED"),
    isPendingOwner: Array.isArray(o.vehicleOwner) && o.vehicleOwner.length === 0,
  };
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
      const res = await bffProxy<unknown>("vehicle/vehicle-checklist-report", {
        query: { page: 1, limit: 50 },
      });
      if (res.success && res.data) {
        const list = unwrapList<unknown>(res.data, ["vehicles", "items", "data"]);
        setRows(list.map(normalizeChecklistRow));
      } else {
        setRows([]);
      }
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
        r.contactNumber.toLowerCase().includes(q) ||
        r.sthaniya.toLowerCase().includes(q) ||
        r.assignedDriver.toLowerCase().includes(q)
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
          {r.isPendingOwner && <Badge count="Pending" color="#faad14" />}
        </Space>
      ),
    },
    {
      title: "Vehicle Owner",
      key: "vehicleOwner",
      render: (_, r) => (
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
          <span>{r.vehicleOwnerName}</span>
          <DocBadge ok={r.ownerLoggedIn} />
        </div>
      ),
    },
    {
      title: "Contact Number",
      dataIndex: "contactNumber",
      key: "contactNumber",
    },
    {
      title: "Sthaniya",
      dataIndex: "sthaniya",
      key: "sthaniya",
    },
    {
      title: "Document Checklist",
      key: "documentChecklist",
      render: (_, r) => {
        const items = [
          { label: "Bluebook", ok: r.bluebook },
          { label: "Insurance", ok: r.insurance },
          { label: "Route Permit", ok: r.routePermit },
          { label: "Check Pass", ok: r.checkPass },
        ];
        return (
          <Popover
            title="Document Checklist"
            content={
              <Space direction="vertical" size={4}>
                {items.map((item) => (
                  <div
                    key={item.label}
                    style={{ display: "flex", justifyContent: "space-between", gap: 16 }}
                  >
                    <span>{item.label}:</span>
                    <DocBadge ok={item.ok} />
                  </div>
                ))}
              </Space>
            }
          >
            <a style={{ fontWeight: 500 }}>View Checklist</a>
          </Popover>
        );
      },
    },
    {
      title: "GPS Detail",
      dataIndex: "gpsDetail",
      key: "gpsDetail",
    },
    {
      title: "Assigned Driver",
      key: "assignedDriver",
      render: (_, r) => (
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
          <span>{r.assignedDriver}</span>
          <DocBadge ok={r.driverLoggedIn} />
        </div>
      ),
    },
    {
      title: "Tracking Details",
      dataIndex: "trackingDetails",
      key: "trackingDetails",
      render: (val: string) => (
        <Tag color={val === "YES" || val === "Active" ? "success" : "default"}>
          {val}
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
      scrollX={1200}
      searchValue={search}
      onSearchChange={setSearch}
      onRefresh={() => {
        setLoading(true);
        void fetchChecklist();
      }}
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
        "Contact Number": r.contactNumber,
        Sthaniya: r.sthaniya,
        Bluebook: r.bluebook ? "Yes" : "No",
        Insurance: r.insurance ? "Yes" : "No",
        "Route Permit": r.routePermit ? "Yes" : "No",
        "Check Pass": r.checkPass ? "Yes" : "No",
        "GPS Detail": r.gpsDetail,
        "Assigned Driver": r.assignedDriver,
        "Tracking Details": r.trackingDetails,
      })}
    />
  );
}

export default VehicleChecklistReportView;
