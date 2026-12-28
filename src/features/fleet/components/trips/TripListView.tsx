"use client";

import React, { useCallback, useMemo, useState } from "react";
import { EditOutlined, EyeOutlined, PlusOutlined } from "@ant-design/icons";
import { Button, Form, Select, Space, Tooltip, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import type { TripDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import { color } from "@/core/theme/tokens";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { unwrapList } from "@/features/users-roles/utils";
import { fleetApi } from "../../api/fleetApi";
import { normalizeTrip, type NormalizedTrip } from "../../api/fleetNormalizers";
import { formatDualDate } from "../../utils/plateNumber";

async function enrichMissingLabelsOnce(trips: TripDto[]): Promise<TripDto[]> {
  const missingCoords = trips.flatMap((t) => {
    const items: Array<{ lat: number; lng: number }> = [];
    if (!t.pickupLabel && Number.isFinite(t.pickupLat) && Number.isFinite(t.pickupLng)) {
      items.push({ lat: t.pickupLat, lng: t.pickupLng });
    }
    if (!t.deliveryLabel && Number.isFinite(t.deliveryLat) && Number.isFinite(t.deliveryLng)) {
      items.push({ lat: t.deliveryLat, lng: t.deliveryLng });
    }
    return items;
  });
  if (missingCoords.length === 0) return trips;

  const geoRes = await fleetApi.reverseGeocodeBatch(missingCoords);
  if (!geoRes.success || !Array.isArray(geoRes.data)) return trips;

  const map = new Map(geoRes.data.map((r) => [r.key, r.label]));
  const makeKey = (lat: number, lng: number) => `${lat.toFixed(5)},${lng.toFixed(5)}`;

  return trips.map((t) => ({
    ...t,
    pickupLabel: t.pickupLabel || map.get(makeKey(t.pickupLat, t.pickupLng)) || t.pickupLocation,
    deliveryLabel:
      t.deliveryLabel || map.get(makeKey(t.deliveryLat, t.deliveryLng)) || t.deliveryLocation,
  }));
}

export function TripListView({
  initialTrips,
  completedOnly = false,
}: {
  initialTrips: TripDto[];
  completedOnly?: boolean;
}) {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);

  const [trips, setTrips] = useState<NormalizedTrip[]>(() =>
    initialTrips.map(normalizeTrip)
  );
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftStatus, setDraftStatus] = useState<string | undefined>(undefined);
  const [appliedStatus, setAppliedStatus] = useState<string | undefined>(undefined);

  const canCreate = !completedOnly && Boolean(userProfile) && hasPermission(userProfile, "trip:create");
  const canUpdate = !completedOnly && Boolean(userProfile) && hasPermission(userProfile, "trip:update");

  const handleRefresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = completedOnly
        ? await fleetApi.listCompletedTrips({ page: 1, limit: 50 })
        : await fleetApi.listTrips({ page: 1, limit: 50 });
      if (res.success && res.data) {
        const list = unwrapList<unknown>(res.data, ["items", "trips", "data"]).map(
          normalizeTrip
        );
        const enriched = await enrichMissingLabelsOnce(list);
        setTrips(enriched.map(normalizeTrip));
      }
    } finally {
      setLoading(false);
    }
  }, [completedOnly]);

  const filteredTrips = useMemo(() => {
    const q = search.trim().toLowerCase();
    return trips.filter((t) => {
      if (completedOnly && t.status !== "completed") return false;
      if (appliedStatus && t.status !== appliedStatus) return false;
      if (!q) return true;
      return (
        t.tripCode.toLowerCase().includes(q) ||
        t.vehicleNumber.toLowerCase().includes(q) ||
        t.driverName.toLowerCase().includes(q) ||
        (t.orderCode ?? "").toLowerCase().includes(q) ||
        (t.pickupLabel || t.pickupLocation).toLowerCase().includes(q) ||
        (t.deliveryLabel || t.deliveryLocation).toLowerCase().includes(q)
      );
    });
  }, [trips, completedOnly, appliedStatus, search]);

  const columns: ColumnsType<NormalizedTrip> = [
    {
      title: "Trip No.",
      dataIndex: "tripCode",
      key: "tripCode",
      render: (val: string, r) => (
        <Link href={`/trip/details/${r.tripId}`} style={{ fontWeight: 700, color: color.TEXT_COLOR }}>
          {val}
        </Link>
      ),
    },
    {
      title: "Vehicle No.",
      dataIndex: "vehicleNumber",
      key: "vehicleNumber",
      render: (val: string, r) => (
        <Space direction="vertical" size={2}>
          <Typography.Text strong>{val}</Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {r.driverName}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: "From",
      key: "pickupLabel",
      render: (_, r) => r.pickupLabel || r.pickupLocation || "—",
    },
    {
      title: "To",
      key: "deliveryLabel",
      render: (_, r) => r.deliveryLabel || r.deliveryLocation || "—",
    },
    {
      title: "Order Number",
      dataIndex: "orderCode",
      key: "orderCode",
      render: (val?: string | null) => val || "Manual Trip",
    },
    {
      title: "Trip Status",
      dataIndex: "status",
      key: "status",
      render: (val: string) => <StatusTag status={val} />,
    },
    {
      title: "Created on",
      key: "scheduledDate",
      render: (_, r) => formatDualDate(r.scheduledDate || r.createdAt),
    },
    {
      title: "Created by",
      dataIndex: "createdByName",
      key: "createdByName",
      render: (val?: string) => val || "—",
    },
    {
      title: "Action",
      key: "actions",
      fixed: "right",
      width: 170,
      render: (_, r) => {
        const lockedEdit =
          Boolean(r.orderId) ||
          ["journey_started", "en_route", "on_hold", "completed"].includes(r.status);
        return (
          <Space size={4}>
            <Button
              type="link"
              size="small"
              icon={<EyeOutlined />}
              style={{ color: color.PRIMARY, fontWeight: 600 }}
              onClick={() => router.push(`/trip/details/${r.tripId}`)}
            >
              View
            </Button>
            {canUpdate && (
              <Tooltip
                title={
                  lockedEdit
                    ? "Editing is disabled for active/completed or order-linked trips"
                    : "Edit Trip"
                }
              >
                <Button
                  type="link"
                  size="small"
                  icon={<EditOutlined />}
                  disabled={lockedEdit}
                  onClick={() => router.push(`/trip/edit/${r.tripId}`)}
                >
                  Edit
                </Button>
              </Tooltip>
            )}
          </Space>
        );
      },
    },
  ];

  return (
    <div>
      <PageHeader
        title={completedOnly ? "Completed Trips" : "Trips"}
        subtitle={
          completedOnly
            ? "Archive of delivered and settled freight trips"
            : "Track, manage, and dispatch active freight trips"
        }
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: completedOnly ? "Completed Trips" : "Trips" },
        ]}
        extra={
          <Space wrap>
            <Button onClick={() => router.push("/trip-schedule")}>Trip Calendar</Button>
            {canCreate && (
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => router.push("/trip/create")}
              >
                Create New Trip
              </Button>
            )}
          </Space>
        }
      />

      <DataTable<NormalizedTrip>
        rowKey="tripId"
        columns={columns}
        dataSource={filteredTrips}
        loading={loading}
        searchValue={search}
        searchPlaceholder="Search trip code, vehicle, driver, location..."
        onSearchChange={setSearch}
        onOpenFilter={completedOnly ? undefined : () => setFilterOpen(true)}
        onRefresh={() => void handleRefresh()}
      />

      <FilterDrawer
        open={filterOpen}
        title="Filter Trips"
        onClose={() => setFilterOpen(false)}
        onApply={() => {
          setAppliedStatus(draftStatus);
          setFilterOpen(false);
        }}
        onReset={() => {
          setDraftStatus(undefined);
          setAppliedStatus(undefined);
          setFilterOpen(false);
        }}
      >
        <Form layout="vertical">
          <Form.Item label="Trip Status">
            <Select
              allowClear
              placeholder="All statuses"
              value={draftStatus}
              onChange={setDraftStatus}
              options={[
                { label: "Created", value: "created" },
                { label: "Journey Started", value: "journey_started" },
                { label: "En Route", value: "en_route" },
                { label: "On Hold", value: "on_hold" },
                { label: "Resume Journey", value: "resume_journey" },
                { label: "Completed", value: "completed" },
              ]}
            />
          </Form.Item>
        </Form>
      </FilterDrawer>
    </div>
  );
}

export default TripListView;
