"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  DeleteOutlined,
  EditOutlined,
  EnvironmentOutlined,
  PlusOutlined,
} from "@ant-design/icons";
import { Button, Card, Col, Form, Input, Row, Space, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import { appMessage as message } from "@/core/theme/feedback";
import { color } from "@/core/theme/tokens";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import MapCanvas from "@/features/shared/components/MapCanvas";
import PageHeader from "@/features/shared/components/PageHeader";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { fleetApi } from "../../api/fleetApi";
import {
  normalizeCheckpoint,
  type NormalizedCheckpoint,
} from "../../api/fleetNormalizers";

export function VirtualCheckpointListView() {
  const router = useRouter();
  const [checkpoints, setCheckpoints] = useState<NormalizedCheckpoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftAddress, setDraftAddress] = useState("");
  const [appliedAddress, setAppliedAddress] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<NormalizedCheckpoint | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchCheckpoints = useCallback(async () => {
    const res = await fleetApi.listCheckpoints({ page: 1, limit: 100 });
    if (res.success && res.data) {
      return unwrapList<unknown>(res.data, [
        "items",
        "allCheckpoints",
        "checkpoints",
        "data",
      ]).map(normalizeCheckpoint);
    }
    return null;
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchCheckpoints();
      if (list) setCheckpoints(list);
    } finally {
      setLoading(false);
    }
  }, [fetchCheckpoints]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const list = await fetchCheckpoints();
        if (active && list) setCheckpoints(list);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchCheckpoints]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const fa = appliedAddress.trim().toLowerCase();
    return checkpoints.filter((c) => {
      if (fa && !(c.address ?? "").toLowerCase().includes(fa)) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.address ?? "").toLowerCase().includes(q)
      );
    });
  }, [checkpoints, search, appliedAddress]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fleetApi.deleteCheckpoint(deleteTarget.checkpointId);
      if (res.success) {
        message.success("Virtual checkpoint deleted successfully");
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

  const columns: ColumnsType<NormalizedCheckpoint> = [
    {
      title: "Virtual Checkpoint Name",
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
      title: "Address",
      key: "address",
      render: (_, r) =>
        r.address || `${r.latitude.toFixed(5)}, ${r.longitude.toFixed(5)}`,
    },
    {
      title: "Action",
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
        title="Virtual Checkpoint"
        subtitle="Create and manage virtual checkpoint."
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Virtual Checkpoint" }]}
        extra={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => router.push("/virtual-checkpoint/create")}
          >
            + Create New Virtual Checkpoint
          </Button>
        }
      />

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={14}>
          <DataTable<NormalizedCheckpoint>
            rowKey="checkpointId"
            columns={columns}
            dataSource={filtered}
            loading={loading}
            searchValue={search}
            searchPlaceholder="Search checkpoint name or address..."
            onSearchChange={setSearch}
            onOpenFilter={() => setFilterOpen(true)}
            activeFilterCount={appliedAddress ? 1 : 0}
            onRefresh={() => void loadData()}
            scrollX={600}
          />
        </Col>
        <Col xs={24} xl={10}>
          <Card
            title="Geofence Coverage Map"
            style={{ borderRadius: 12, borderColor: color.BORDER_GREY }}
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
                subtitle: cp.address || `Radius: ${cp.radiusMeters}m`,
                color: color.PRIMARY,
              }))}
            />
          </Card>
        </Col>
      </Row>

      <FilterDrawer
        open={filterOpen}
        title="Filter Virtual Checkpoint"
        onClose={() => setFilterOpen(false)}
        onApply={() => {
          setAppliedAddress(draftAddress);
          setFilterOpen(false);
        }}
        onReset={() => {
          setDraftAddress("");
          setAppliedAddress("");
          setFilterOpen(false);
        }}
      >
        <Form layout="vertical">
          <Form.Item label="Address">
            <Input
              placeholder="Filter by address..."
              value={draftAddress}
              onChange={(e) => setDraftAddress(e.target.value)}
            />
          </Form.Item>
        </Form>
      </FilterDrawer>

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
