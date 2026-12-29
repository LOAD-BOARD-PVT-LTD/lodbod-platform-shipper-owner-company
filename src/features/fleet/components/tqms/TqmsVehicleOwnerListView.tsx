"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  EyeOutlined,
} from "@ant-design/icons";
import { Button, Descriptions, Drawer, Select, Space, Tag, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { hasPermission } from "@/core/auth/rbac";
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
import { normalizeTqmsUserRow, type TqmsUserRow } from "../../api/fleetNormalizers";
import { formatDualDate } from "../../utils/plateNumber";
import AccessRestrictedCard from "../AccessRestrictedCard";

export function TqmsVehicleOwnerListView() {
  const userProfile = useAppStore((s) => s.userProfile);
  const canAccess = hasPermission(userProfile, [
    "tqms:list_all",
    "tqms:list",
    "vehicle_owner:list_all",
  ]);
  const canReview = hasPermission(userProfile, [
    "tqms:update",
    "vehicle:approve",
    "vehicle_owner:update",
  ]);

  const [owners, setOwners] = useState<TqmsUserRow[]>([]);
  const [loading, setLoading] = useState(canAccess);
  const [search, setSearch] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftOwnerType, setDraftOwnerType] = useState<string | undefined>();
  const [appliedOwnerType, setAppliedOwnerType] = useState<string | undefined>();

  const [selectedOwner, setSelectedOwner] = useState<TqmsUserRow | null>(null);
  const [actionTarget, setActionTarget] = useState<{
    row: TqmsUserRow;
    action: "approved" | "rejected";
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const fetchOwners = useCallback(async () => {
    const res = await fleetApi.listTqmsUsers({
      status: "pending",
      type: "vehicleowner",
      page: 1,
      limit: 100,
    });
    if (res.success && res.data) {
      return unwrapList<unknown>(res.data, ["users", "vehicleOwners", "data", "items"]).map(
        (item, idx) => normalizeTqmsUserRow(item, idx)
      );
    }
    return null;
  }, []);

  const loadOwners = useCallback(async () => {
    if (!canAccess) return;
    setLoading(true);
    try {
      const list = await fetchOwners();
      if (list) setOwners(list);
    } finally {
      setLoading(false);
    }
  }, [canAccess, fetchOwners]);

  useEffect(() => {
    if (!canAccess) return;
    let active = true;
    (async () => {
      try {
        const list = await fetchOwners();
        if (active && list) setOwners(list);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [canAccess, fetchOwners]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return owners.filter((o) => {
      if (appliedOwnerType && o.ownerType.toUpperCase() !== appliedOwnerType) return false;
      if (!q) return true;
      return (
        o.name.toLowerCase().includes(q) ||
        o.vehicleNumber.toLowerCase().includes(q) ||
        o.contactNumber.toLowerCase().includes(q) ||
        o.ownerType.toLowerCase().includes(q)
      );
    });
  }, [owners, search, appliedOwnerType]);

  const handleConfirmAction = async () => {
    if (!actionTarget || !canReview) return;
    setSubmitting(true);
    try {
      const { row, action } = actionTarget;
      const res = await fleetApi.submitTqmsUserAction({
        id: Number(row.id),
        status: action,
        type: "vehicleowner",
        userId: row.userId ?? row.id,
        vehicleOwnerId: row.id,
        tqmsId: row.tqmsId ?? row.id,
        tqmsVerified: action === "approved",
      });

      if (res.success) {
        setOwners((prev) =>
          prev.map((o) =>
            o.id === row.id
              ? { ...o, status: action === "approved" ? "APPROVED" : "REJECTED" }
              : o
          )
        );
        message.success(
          action === "approved"
            ? `Approved TQMS vehicle owner ${row.name}`
            : `Rejected TQMS vehicle owner ${row.name}`
        );
        setActionTarget(null);
      } else {
        message.error(res.error?.message || "TQMS action failed");
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!canAccess) {
    return (
      <AccessRestrictedCard subtitle="You do not have permission to access TQMS Vehicle Owners." />
    );
  }

  const columns: ColumnsType<TqmsUserRow> = [
    {
      title: "Vehicle Number",
      dataIndex: "vehicleNumber",
      key: "vehicleNumber",
      render: (val: string) => <Typography.Text strong>{val}</Typography.Text>,
    },
    {
      title: "Name",
      dataIndex: "name",
      key: "name",
      render: (val: string) => <Typography.Text strong>{val}</Typography.Text>,
    },
    {
      title: "Contact Number",
      dataIndex: "contactNumber",
      key: "contactNumber",
    },
    {
      title: "Owner Type",
      dataIndex: "ownerType",
      key: "ownerType",
      render: (val: string) => <Tag>{val}</Tag>,
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (val: string) => <StatusTag status={val} />,
    },
    {
      title: "Action",
      key: "action",
      width: 240,
      render: (_, record) => (
        <Space size={4}>
          <Button
            type="link"
            size="small"
            icon={<EyeOutlined />}
            style={{ color: color.PRIMARY, fontWeight: 600 }}
            onClick={() => setSelectedOwner(record)}
          >
            View
          </Button>
          {canReview && (
            <>
              <Button
                type="link"
                size="small"
                icon={<CheckCircleOutlined />}
                style={{ color: color.SUCCESS, fontWeight: 600 }}
                onClick={() => setActionTarget({ row: record, action: "approved" })}
              >
                Approve
              </Button>
              <Button
                type="link"
                size="small"
                danger
                icon={<CloseCircleOutlined />}
                onClick={() => setActionTarget({ row: record, action: "rejected" })}
              >
                Reject
              </Button>
            </>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="TQMS Vehicle Owners"
        subtitle="Review and approve pending TQMS vehicle owner registrations"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "TQMS Vehicle Owners" }]}
      />

      <DataTable<TqmsUserRow>
        rowKey="id"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        searchValue={search}
        searchPlaceholder="Search vehicle number, name, contact..."
        onSearchChange={setSearch}
        onOpenFilter={() => setFilterOpen(true)}
        activeFilterCount={appliedOwnerType ? 1 : 0}
        onRefresh={() => void loadOwners()}
      />

      <FilterDrawer
        open={filterOpen}
        title="Filter TQMS Vehicle Owners"
        onClose={() => setFilterOpen(false)}
        onApply={() => {
          setAppliedOwnerType(draftOwnerType);
          setFilterOpen(false);
        }}
        onReset={() => {
          setDraftOwnerType(undefined);
          setAppliedOwnerType(undefined);
          setFilterOpen(false);
        }}
      >
        <div>
          <Typography.Text strong>Owner Type</Typography.Text>
          <Select
            allowClear
            style={{ width: "100%", marginTop: 8 }}
            placeholder="Select owner type"
            value={draftOwnerType}
            onChange={setDraftOwnerType}
            options={[
              { label: "Individual", value: "INDIVIDUAL" },
              { label: "Company", value: "COMPANY" },
              { label: "Beneficiary", value: "BENEFICIARY" },
              { label: "Paper", value: "PAPER" },
            ]}
          />
        </div>
      </FilterDrawer>

      <Drawer
        open={Boolean(selectedOwner)}
        title="Vehicle Owner TQMS Profile"
        width={480}
        onClose={() => setSelectedOwner(null)}
      >
        {selectedOwner && (
          <Descriptions column={1} bordered size="small">
            <Descriptions.Item label="Vehicle Number">
              {selectedOwner.vehicleNumber}
            </Descriptions.Item>
            <Descriptions.Item label="Name">{selectedOwner.name}</Descriptions.Item>
            <Descriptions.Item label="Contact Number">
              {selectedOwner.contactNumber}
            </Descriptions.Item>
            <Descriptions.Item label="Email">
              {selectedOwner.email || "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Owner Type">
              {selectedOwner.ownerType}
            </Descriptions.Item>
            <Descriptions.Item label="Address">
              {selectedOwner.address || "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Status">
              <StatusTag status={selectedOwner.status} />
            </Descriptions.Item>
            <Descriptions.Item label="Registered">
              {formatDualDate(selectedOwner.createdAt)}
            </Descriptions.Item>
          </Descriptions>
        )}
      </Drawer>

      <ConfirmModal
        open={Boolean(actionTarget)}
        title={
          actionTarget?.action === "approved"
            ? "Approve TQMS Vehicle Owner"
            : "Reject TQMS Vehicle Owner"
        }
        description={
          actionTarget
            ? `Confirm ${
                actionTarget.action === "approved" ? "approving" : "rejecting"
              } TQMS owner ${actionTarget.row.name}?`
            : undefined
        }
        danger={actionTarget?.action === "rejected"}
        confirmText={actionTarget?.action === "approved" ? "Approve" : "Reject"}
        loading={submitting}
        onConfirm={handleConfirmAction}
        onCancel={() => setActionTarget(null)}
      />
    </div>
  );
}

export default TqmsVehicleOwnerListView;
