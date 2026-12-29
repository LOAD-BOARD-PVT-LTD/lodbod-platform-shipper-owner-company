"use client";

import React, { useCallback, useMemo, useState } from "react";
import { DeleteOutlined, EditOutlined, EyeOutlined, PlusOutlined } from "@ant-design/icons";
import { Button, Form, Select, Space, Tooltip, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import type { TripDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import { color } from "@/core/theme/tokens";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { unwrapList } from "@/features/shared/utils/dataUtils";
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
  const [deleteTarget, setDeleteTarget] = useState<NormalizedTrip | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canCreate = !completedOnly && Boolean(userProfile) && hasPermission(userProfile, "trip:create");
  const canUpdate = !completedOnly && Boolean(userProfile) && hasPermission(userProfile, "trip:update");
  const canDelete = !completedOnly && Boolean(userProfile) && hasPermission(userProfile, "trip:delete");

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

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fleetApi.deleteTrip(deleteTarget.tripId);
      if (res.success) {
        message.success("Trip deleted successfully");
        setDeleteTarget(null);
        await handleRefresh();
      } else {
        message.error(res.error?.message || "Trip delete failed");
      }
    } finally {
      setDeleting(false);
    }
  };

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
      title: "Vehicle No.",
      dataIndex: "vehicleNumber",
      key: "vehicleNumber",
      render: (val: string, r) => (
        <Space direction="vertical" size={2}>
          <Link href={`/trip/details/${r.tripId}`} style={{ fontWeight: 700, color: color.TEXT_COLOR }}>
            {val || r.tripCode}
          </Link>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {r.tripCode} {r.driverName && r.driverName !== "—" ? `• ${r.driverName}` : ""}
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
      render: (val?: string | null) => val || "N/A",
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
      width: 220,
      render: (_, r) => {
        const lockedEdit =
          Boolean(r.orderId) ||
          ["journey_started", "en_route", "on_hold", "completed"].includes(r.status);
        const lockedDelete = Boolean(r.orderId) || r.status === "completed";
        return (
          <Space size={4}>
            {canDelete && (
              <Tooltip
                title={
                  lockedDelete
                    ? "Deleting is disabled for completed or order-linked trips"
                    : "Delete Trip"
                }
              >
                <Button
                  type="link"
                  size="small"
                  danger
                  icon={<DeleteOutlined />}
                  disabled={lockedDelete}
                  onClick={() => setDeleteTarget(r)}
                >
                  Delete
                </Button>
              </Tooltip>
            )}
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
            <Link
              href={`/trip/details/${r.tripId}`}
              style={{
                color: color.PRIMARY,
                fontWeight: 600,
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                padding: "0 6px",
              }}
            >
              <EyeOutlined />
              View
            </Link>
          </Space>
        );
      },
    },
  ];

  return (
    <div>
      <PageHeader
        title={completedOnly ? "Completed Trips" : "Trip"}
        subtitle={
          completedOnly
            ? "Track completed trips."
            : "Track, manage and create trips."
        }
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: completedOnly ? "Completed Trips" : "Trip" },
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
                + Create New Trip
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
        activeFilterCount={appliedStatus ? 1 : 0}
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

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Trip"
        description={`Are you sure you want to delete trip ${deleteTarget?.tripCode}?`}
        danger
        confirmText="Delete"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export default TripListView;
