"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  DeleteOutlined,
  EditOutlined,
  EnvironmentOutlined,
  PlusOutlined,
  } from "@ant-design/icons";
import { Button,
  Card,
  Col,
  Row,
  Space,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import type { VirtualCheckpointDto } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import MapCanvas from "@/features/shared/components/MapCanvas";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { fleetApi } from "../../api/fleetApi";
import { formatDualDate } from "../../utils/plateNumber";
import { appMessage as message } from "@/core/theme/feedback";

export function VirtualCheckpointListView() {
  const router = useRouter();
  const [checkpoints, setCheckpoints] = useState<VirtualCheckpointDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<VirtualCheckpointDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fleetApi.listCheckpoints({ page: 1, limit: 100 });
      if (res.success && Array.isArray(res.data)) {
        setCheckpoints(res.data);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fleetApi.listCheckpoints({ page: 1, limit: 100 });
        if (active && res.success && Array.isArray(res.data)) {
          setCheckpoints(res.data);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return checkpoints;
    return checkpoints.filter((c) => c.name.toLowerCase().includes(q));
  }, [checkpoints, search]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fleetApi.deleteCheckpoint(deleteTarget.checkpointId);
      if (res.success) {
        message.success("Virtual checkpoint deleted");
        setDeleteTarget(null);
        await loadData();
      } else {
        message.error(res.error?.message || "Failed to delete checkpoint");
      }
    } finally {
      setDeleting(false);
    }
  };

  const mapCheckpoints = useMemo(
    () =>
      filtered.map((cp) => ({
        id: cp.checkpointId,
        name: cp.name,
        lat: cp.latitude,
        lng: cp.longitude,
        radiusMeters: cp.radiusMeters,
      })),
    [filtered]
  );

  const mapCenter = useMemo(() => {
    if (filtered.length > 0) {
      return { lat: filtered[0].latitude, lng: filtered[0].longitude };
    }
    return { lat: 27.6902, lng: 85.2073 };
  }, [filtered]);

  const columns: ColumnsType<VirtualCheckpointDto> = [
    {
      title: "Checkpoint Name",
      dataIndex: "name",
      key: "name",
      render: (val: string) => (
        <Space>
          <EnvironmentOutlined style={{ color: color.PRIMARY }} />
          <Typography.Text strong>{val}</Typography.Text>
        </Space>
      ),
    },
    {
      title: "Coordinates",
      key: "coords",
      render: (_, r) => `${r.latitude.toFixed(5)}, ${r.longitude.toFixed(5)}`,
    },
    {
      title: "Geofence Radius",
      dataIndex: "radiusMeters",
      key: "radiusMeters",
      render: (val: number) => `${val} m`,
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (val: string) => <StatusTag status={val} />,
    },
    {
      title: "Created At",
      dataIndex: "createdAt",
      key: "createdAt",
      render: (val: string) => formatDualDate(val),
    },
    {
      title: "Actions",
      key: "actions",
      width: 170,
      render: (_, r) => (
        <Space size={4}>
          <Button
            type="link"
            size="small"
            icon={<EditOutlined />}
            onClick={() => router.push(`/virtual-checkpoint/edit/${r.checkpointId}`)}
          >
            Edit
          </Button>
          <Button
            type="link"
            size="small"
            danger
            icon={<DeleteOutlined />}
            onClick={() => setDeleteTarget(r)}
          >
            Delete
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Virtual Checkpoints"
        subtitle="Configure geofenced highway checkpoints and radius zones"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Virtual Checkpoints" }]}
        extra={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => router.push("/virtual-checkpoint/create")}
          >
            Create Checkpoint
          </Button>
        }
      />

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={14}>
          <DataTable<VirtualCheckpointDto>
            rowKey="checkpointId"
            columns={columns}
            dataSource={filtered}
            loading={loading}
            searchValue={search}
            searchPlaceholder="Search checkpoint name..."
            onSearchChange={setSearch}
            onRefresh={() => void loadData()}
          />
        </Col>
        <Col xs={24} xl={10}>
          <Card
            title="Geofence Coverage Map"
            style={{ borderRadius: 10, borderColor: color.BORDER_GREY }}
          >
            <MapCanvas
              key={`cp-list-${filtered.length}`}
              center={mapCenter}
              zoom={9}
              height={420}
              checkpoints={mapCheckpoints}
              markers={filtered.map((cp) => ({
                id: cp.checkpointId,
                lat: cp.latitude,
                lng: cp.longitude,
                title: cp.name,
                subtitle: `Radius: ${cp.radiusMeters}m`,
                color: color.PRIMARY,
              }))}
            />
          </Card>
        </Col>
      </Row>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Virtual Checkpoint"
        description={`Are you sure you want to delete "${deleteTarget?.name}"?`}
        danger
        confirmText="Delete"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export default VirtualCheckpointListView;
