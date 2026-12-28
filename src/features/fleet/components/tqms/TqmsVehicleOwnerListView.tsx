"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircleOutlined,
  EyeOutlined } from "@ant-design/icons";
import { Button,
  Descriptions,
  Drawer,
  Space,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import type { VehicleOwnerDto } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { normalizeVehicleOwner } from "@/features/users-roles/normalizers";
import { unwrapList } from "@/features/users-roles/utils";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { fleetApi } from "../../api/fleetApi";
import { formatDualDate } from "../../utils/plateNumber";
import { appMessage as message } from "@/core/theme/feedback";

export function TqmsVehicleOwnerListView() {
  const [owners, setOwners] = useState<VehicleOwnerDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedOwner, setSelectedOwner] = useState<VehicleOwnerDto | null>(null);
  const [verifyTarget, setVerifyTarget] = useState<VehicleOwnerDto | null>(null);
  const [verifying, setVerifying] = useState(false);

  const loadOwners = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fleetApi.listVehicleOwners({ page: 1, limit: 100 });
      if (res.success && res.data) {
        setOwners(
          unwrapList<unknown>(res.data, ["vehicleOwners", "data", "items"]).map(
            normalizeVehicleOwner
          )
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fleetApi.listVehicleOwners({ page: 1, limit: 100 });
        if (active && res.success && res.data) {
          setOwners(
            unwrapList<unknown>(res.data, ["vehicleOwners", "data", "items"]).map(
              normalizeVehicleOwner
            )
          );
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
    if (!q) return owners;
    return owners.filter(
      (o) =>
        o.fullName.toLowerCase().includes(q) ||
        (o.companyName ?? "").toLowerCase().includes(q) ||
        o.contactNumber.includes(q) ||
        o.email.toLowerCase().includes(q)
    );
  }, [owners, search]);

  const handleConfirmVerify = async () => {
    if (!verifyTarget) return;
    setVerifying(true);
    try {
      const res = await bffProxy<{ updated?: boolean }>(
        `users/account-approval/${verifyTarget.userId}`,
        {
          method: "POST",
          body: { status: "APPROVED", approved: true },
        }
      );
      if (res.success) {
        await bffProxy(`users/tqms/${verifyTarget.userId}/review`, {
          method: "POST",
          body: {
            vehicleOwnerId: verifyTarget.vehicleOwnerId,
            tqmsVerified: true,
            status: "APPROVED",
          },
        });
        setOwners((prev) =>
          prev.map((o) =>
            o.vehicleOwnerId === verifyTarget.vehicleOwnerId
              ? { ...o, tqmsVerified: true, isApproved: true, status: "ACTIVE" }
              : o
          )
        );
        message.success(`TQMS verification completed for ${verifyTarget.fullName}`);
        setVerifyTarget(null);
      } else {
        message.error(res.error?.message || "TQMS verification failed");
      }
    } finally {
      setVerifying(false);
    }
  };

  const columns: ColumnsType<VehicleOwnerDto> = [
    {
      title: "Owner Name",
      dataIndex: "fullName",
      key: "fullName",
      render: (val: string) => <Typography.Text strong>{val}</Typography.Text>,
    },
    {
      title: "Company",
      dataIndex: "companyName",
      key: "companyName",
      render: (val?: string | null) => val || "Individual",
    },
    {
      title: "Contact",
      dataIndex: "contactNumber",
      key: "contactNumber",
    },
    {
      title: "PAN Number",
      dataIndex: "panNumber",
      key: "panNumber",
      render: (val?: string | null) => val || "—",
    },
    {
      title: "Vehicles",
      dataIndex: "totalVehicles",
      key: "totalVehicles",
    },
    {
      title: "TQMS Status",
      key: "tqmsVerified",
      render: (_, r) => (
        <Tag color={r.tqmsVerified ? "success" : "warning"}>
          {r.tqmsVerified ? "TQMS Verified" : "Pending Verification"}
        </Tag>
      ),
    },
    {
      title: "Account Status",
      dataIndex: "status",
      key: "status",
      render: (val: string) => <StatusTag status={val} />,
    },
    {
      title: "Action",
      key: "action",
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
          {!record.tqmsVerified && (
            <Button
              type="link"
              size="small"
              icon={<CheckCircleOutlined />}
              style={{ color: color.SUCCESS, fontWeight: 600 }}
              onClick={() => setVerifyTarget(record)}
            >
              Verify
            </Button>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="TQMS Vehicle Owners"
        subtitle="Review and verify vehicle owner KYC and TQMS compliance"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "TQMS Vehicle Owners" }]}
      />

      <DataTable<VehicleOwnerDto>
        rowKey="vehicleOwnerId"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        searchValue={search}
        searchPlaceholder="Search owner name, company, phone..."
        onSearchChange={setSearch}
        onRefresh={() => void loadOwners()}
      />

      <Drawer
        open={Boolean(selectedOwner)}
        title="Vehicle Owner TQMS Profile"
        width={480}
        onClose={() => setSelectedOwner(null)}
      >
        {selectedOwner && (
          <Descriptions column={1} bordered size="small">
            <Descriptions.Item label="Full Name">{selectedOwner.fullName}</Descriptions.Item>
            <Descriptions.Item label="Company">{selectedOwner.companyName || "—"}</Descriptions.Item>
            <Descriptions.Item label="Email">{selectedOwner.email}</Descriptions.Item>
            <Descriptions.Item label="Contact Number">{selectedOwner.contactNumber}</Descriptions.Item>
            <Descriptions.Item label="PAN Number">{selectedOwner.panNumber || "—"}</Descriptions.Item>
            <Descriptions.Item label="Total Vehicles">{selectedOwner.totalVehicles}</Descriptions.Item>
            <Descriptions.Item label="Points Balance">{selectedOwner.pointsBalance}</Descriptions.Item>
            <Descriptions.Item label="TQMS Verified">
              {selectedOwner.tqmsVerified ? "Yes" : "Pending"}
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
        open={Boolean(verifyTarget)}
        title="Verify Vehicle Owner in TQMS"
        description={`Confirm TQMS KYC verification for ${verifyTarget?.fullName}?`}
        confirmText="Verify Owner"
        loading={verifying}
        onConfirm={handleConfirmVerify}
        onCancel={() => setVerifyTarget(null)}
      />
    </div>
  );
}

export default TqmsVehicleOwnerListView;
