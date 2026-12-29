"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { EyeOutlined, ReloadOutlined } from "@ant-design/icons";
import { Alert, Button, Descriptions, Modal, Tag } from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import { normalizeVehicle } from "@/features/fleet/api/fleetNormalizers";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatDateOnly, formatDateTime, unwrapList } from "@/features/shared/utils/dataUtils";
import ReportTableShell, { type ReportFilterState } from "./ReportTableShell";

export type GpsReportKind = "device" | "summary" | "overspeed";

interface GpsReportRow {
  id: string;
  dateIso?: string;
  status?: string;
  searchable: string;
  fields: Record<string, string | number>;
}

const GPS_META: Record<
  GpsReportKind,
  {
    title: string;
    subtitle: string;
    exportName: string;
    columns: Array<{ key: string; title: string }>;
    statusOptions: Array<{ label: string; value: string }>;
  }
> = {
  device: {
    title: "GPS Device Report",
    subtitle: "Active GPS hardware inventory, last telemetry heartbeat, and device expiry dates",
    exportName: "gps_device_report",
    columns: [
      { key: "vehicleNumber", title: "Vehicle Number" },
      { key: "lastUpdate", title: "Last Update" },
      { key: "expiryDate", title: "Expiry Date" },
      { key: "status", title: "Status" },
    ],
    statusOptions: [
      { label: "Online", value: "ONLINE" },
      { label: "Idle", value: "IDLE" },
      { label: "Offline", value: "OFFLINE" },
    ],
  },
  summary: {
    title: "Summary Report",
    subtitle: "Distance travelled, average speed, maximum speed, and engine hours per vehicle",
    exportName: "gps_summary_report",
    columns: [
      { key: "vehicleNumber", title: "Vehicle Number" },
      { key: "distanceTravelledKm", title: "Distance Travelled (KM)" },
      { key: "averageSpeedKmh", title: "Average Speed (KM/H)" },
      { key: "maximumSpeedKmh", title: "Maximum Speed (KM/H)" },
      { key: "engineHoursHrs", title: "Engine Hours (Hrs)" },
    ],
    statusOptions: [],
  },
  overspeed: {
    title: "Overspeed Report",
    subtitle: "Overspeed telemetry incidents compared against platform speed-limit thresholds",
    exportName: "gps_overspeed_report",
    columns: [
      { key: "vehicleNumber", title: "Vehicle Number" },
      { key: "eventType", title: "Event Type" },
      { key: "eventDateTime", title: "Event Date and Time" },
      { key: "speed", title: "Speed" },
      { key: "speedLimit", title: "Speed Limit" },
    ],
    statusOptions: [{ label: "Overspeed", value: "OVERSPEED" }],
  },
};

export function GpsReportsView({ kind }: { kind: GpsReportKind }) {
  const meta = GPS_META[kind];
  const [rows, setRows] = useState<GpsReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<ReportFilterState>({
    fromDate: null,
    toDate: null,
  });
  const [detailRow, setDetailRow] = useState<GpsReportRow | null>(null);

  const fetchData = useCallback(async () => {
    try {
      let built: GpsReportRow[] = [];

      if (kind === "device") {
        // Strictly batch Postman-approved calls (zero N+1)
        const [devicesRes, vehiclesRes] = await Promise.all([
          bffProxy<unknown>("device/all-devices"),
          bffProxy<unknown>("vehicle", { query: { page: 1, limit: 100 } }),
        ]);

        if (!devicesRes.success && !vehiclesRes.success) {
          setLoadError(
            devicesRes.error?.message ?? "Unable to load GPS devices from server."
          );
          setRows([]);
          return;
        }

        const devices = unwrapList<Record<string, unknown>>(devicesRes.data, [
          "devices",
          "items",
          "data",
        ]);
        const vehicles = unwrapList<unknown>(vehiclesRes.data, [
          "vehicles",
          "items",
          "data",
        ]).map(normalizeVehicle);

        if (devices.length > 0) {
          built = devices.map((d, idx) => {
            const matchedVeh = vehicles.find(
              (v) => v.vehicleId === Number(d.vehicleId ?? 0)
            );
            const vehicleNumber = String(
              d.vehicleNumber ?? matchedVeh?.vehicleNumber ?? `GPS-${idx + 1}`
            );
            const lastUpdate = String(d.lastUpdate ?? d.lastUpdated ?? d.updatedAt ?? "");
            const expiryDate = String(
              d.expiryDate ?? matchedVeh?.subscriptionExpiryDate ?? ""
            );
            const status = String(d.status ?? "ONLINE").toUpperCase();
            return {
              id: String(d.deviceId ?? d.gpsId ?? idx + 1),
              dateIso: lastUpdate,
              status,
              searchable: `${vehicleNumber} ${status} ${String(d.gpsId ?? "")}`.toLowerCase(),
              fields: {
                vehicleNumber,
                lastUpdate: lastUpdate ? formatDateTime(lastUpdate) : "—",
                expiryDate: expiryDate ? formatDateOnly(expiryDate) : "—",
                status,
              },
            };
          });
        } else {
          built = vehicles
            .filter((v) => v.status !== "OFF_DUTY")
            .map((v) => ({
              id: String(v.vehicleId),
              dateIso: v.createdAt,
              status: v.status === "EN_ROUTE" ? "ONLINE" : "IDLE",
              searchable: `${v.vehicleNumber} ${v.status}`.toLowerCase(),
              fields: {
                vehicleNumber: v.vehicleNumber,
                lastUpdate: formatDateTime(v.createdAt),
                expiryDate: formatDateOnly(v.subscriptionExpiryDate),
                status: v.status === "EN_ROUTE" ? "ONLINE" : "IDLE",
              },
            }));
        }
      } else if (kind === "summary") {
        // Strictly batch Postman-approved calls (zero N+1)
        const [histRes, devicesRes] = await Promise.all([
          bffProxy<unknown>("vehicle/vehicle-log-history/v2", {
            query: { page: 1, limit: 100 },
          }),
          bffProxy<unknown>("device/all-devices"),
        ]);

        if (!histRes.success && !devicesRes.success) {
          setLoadError(
            histRes.error?.message ?? "Unable to load GPS summary metrics."
          );
          setRows([]);
          return;
        }

        const logs = unwrapList<Record<string, unknown>>(histRes.data, [
          "vehicleLogHistory",
          "items",
          "data",
        ]);
        const devices = unwrapList<Record<string, unknown>>(devicesRes.data, [
          "devices",
          "items",
          "data",
        ]);

        if (logs.length > 0) {
          const byVehicle = new Map<
            string,
            { distance: number; speeds: number[]; maxSpeed: number; hours: number; dateIso: string }
          >();
          for (const item of logs) {
            const veh = String(item.vehicleNumber ?? "—");
            const existing = byVehicle.get(veh) ?? {
              distance: 0,
              speeds: [],
              maxSpeed: 0,
              hours: 0,
              dateIso: String(item.date ?? item.entryDate ?? item.createdAt ?? ""),
            };
            existing.distance += Number(item.distanceKm ?? item.distanceCovered ?? 0);
            const avgSp = Number(item.avgSpeed ?? item.speed ?? 0);
            if (avgSp > 0) existing.speeds.push(avgSp);
            existing.maxSpeed = Math.max(
              existing.maxSpeed,
              Number(item.maxSpeed ?? avgSp ?? 0)
            );
            existing.hours += Number(item.engineHours ?? item.durationHrs ?? item.traveledTime ?? 0);
            byVehicle.set(veh, existing);
          }

          built = Array.from(byVehicle.entries()).map(([veh, agg], idx) => {
            const avgSpeed =
              agg.speeds.length > 0
                ? Math.round(
                    agg.speeds.reduce((a, b) => a + b, 0) / agg.speeds.length
                  )
                : 0;
            return {
              id: `${veh}-${idx}`,
              dateIso: agg.dateIso,
              searchable: veh.toLowerCase(),
              fields: {
                vehicleNumber: veh,
                distanceTravelledKm: Number(agg.distance.toFixed(1)),
                averageSpeedKmh: avgSpeed,
                maximumSpeedKmh: agg.maxSpeed,
                engineHoursHrs: Number(agg.hours.toFixed(1)),
              },
            };
          });
        } else if (devices.length > 0) {
          built = devices.map((d, idx) => {
            const veh = String(d.vehicleNumber ?? `GPS-${idx + 1}`);
            const sp = Number(d.speed ?? 0);
            return {
              id: String(d.deviceId ?? idx + 1),
              dateIso: String(d.lastUpdate ?? ""),
              searchable: veh.toLowerCase(),
              fields: {
                vehicleNumber: veh,
                distanceTravelledKm: Number(d.distanceKm ?? 0),
                averageSpeedKmh: sp,
                maximumSpeedKmh: sp,
                engineHoursHrs: Number(d.engineHours ?? 0),
              },
            };
          });
        }
      } else {
        // Overspeed report: strictly batch Postman-approved calls (zero N+1)
        const [speedRes, devicesRes] = await Promise.all([
          bffProxy<unknown>("vehicle/speed-limit"),
          bffProxy<unknown>("device/all-devices"),
        ]);

        if (!speedRes.success && !devicesRes.success) {
          setLoadError(
            devicesRes.error?.message ?? "Unable to load GPS overspeed telemetry."
          );
          setRows([]);
          return;
        }

        const speedList = unwrapList<Record<string, unknown>>(speedRes.data, [
          "speedLimits",
          "items",
          "data",
        ]);
        const speedObj =
          speedList[0] ??
          (speedRes.data && typeof speedRes.data === "object" && !Array.isArray(speedRes.data)
            ? ((speedRes.data as Record<string, unknown>).data &&
              typeof (speedRes.data as Record<string, unknown>).data === "object" &&
              !Array.isArray((speedRes.data as Record<string, unknown>).data)
                ? ((speedRes.data as Record<string, unknown>).data as Record<string, unknown>)
                : (speedRes.data as Record<string, unknown>))
            : {});
        const limitValue = Number(
          speedObj.maxSpeed ?? speedObj.speedLimitKmph ?? 60
        );

        const devices = unwrapList<Record<string, unknown>>(devicesRes.data, [
          "devices",
          "items",
          "data",
        ]);

        built = devices
          .filter((d) => Number(d.speed ?? 0) > limitValue)
          .map((d, idx) => {
            const veh = String(d.vehicleNumber ?? `GPS-${idx + 1}`);
            const sp = Number(d.speed ?? 0);
            const eventTime = String(d.lastUpdate ?? d.lastUpdated ?? new Date().toISOString());
            return {
              id: String(d.deviceId ?? idx + 1),
              dateIso: eventTime,
              status: "OVERSPEED",
              searchable: `${veh} OVERSPEED ${sp}`.toLowerCase(),
              fields: {
                vehicleNumber: veh,
                eventType: "Overspeed",
                eventDateTime: formatDateTime(eventTime),
                speed: `${sp} KM/H`,
                speedLimit: `${limitValue} KM/H`,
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
    void fetchData();
  }, [fetchData]);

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

  const columns: ColumnsType<GpsReportRow> = [
    ...meta.columns.map((c) => ({
      title: c.title,
      key: c.key,
      render: (_: unknown, r: GpsReportRow) => {
        const val = r.fields[c.key];
        if (c.key === "status") {
          return <StatusTag status={String(val ?? "")} />;
        }
        if (c.key === "eventType") {
          return <Tag color="error">{String(val)}</Tag>;
        }
        return String(val ?? "—");
      },
    })),
    {
      title: "Action",
      key: "action",
      width: 100,
      render: (_, r) => (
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
  ];

  return (
    <div>
      {loadError && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message={loadError}
          action={
            <Button
              size="small"
              icon={<ReloadOutlined />}
              onClick={() => {
                setLoading(true);
                setLoadError(null);
                void fetchData();
              }}
            >
              Retry
            </Button>
          }
        />
      )}

      <ReportTableShell<GpsReportRow>
        title={meta.title}
        subtitle={meta.subtitle}
        exportFileName={meta.exportName}
        rowKey="id"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "GPS Device" }, { title: meta.title }]}
        searchValue={search}
        onSearchChange={setSearch}
        onRefresh={() => {
          setLoading(true);
          setLoadError(null);
          void fetchData();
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
                {c.key === "status" ? (
                  <StatusTag status={String(detailRow.fields[c.key] ?? "")} />
                ) : (
                  String(detailRow.fields[c.key] ?? "—")
                )}
              </Descriptions.Item>
            ))}
          </Descriptions>
        )}
      </Modal>
    </div>
  );
}

export default GpsReportsView;
