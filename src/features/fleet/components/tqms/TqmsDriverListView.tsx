"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  EyeOutlined,
} from "@ant-design/icons";
import {
  Button,
  Descriptions,
  Drawer,
  Form,
  Input,
  Modal,
  Space,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { hasPermission } from "@/core/auth/rbac";
import type { DriverDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import { color } from "@/core/theme/tokens";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { normalizeDriver } from "@/features/users-roles/normalizers";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { fleetApi } from "../../api/fleetApi";
import { formatDualDate } from "../../utils/plateNumber";
import AccessRestrictedCard from "../AccessRestrictedCard";

export function TqmsDriverListView() {
  const userProfile = useAppStore((s) => s.userProfile);
  const canAccess = hasPermission(userProfile, [
    "tqms:list_all",
    "tqms:list",
    "driver:list_all",
    "driver:list",
  ]);
  const canReview = hasPermission(userProfile, [
    "tqms:update",
    "vehicle:approve",
    "driver:update",
  ]);

  const [drivers, setDrivers] = useState<DriverDto[]>([]);
  const [loading, setLoading] = useState(canAccess);
  const [search, setSearch] = useState("");
  const [selectedDriver, setSelectedDriver] = useState<DriverDto | null>(null);
  const [actionTarget, setActionTarget] = useState<{
    driver: DriverDto;
    action: "APPROVE" | "REJECT";
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form] = Form.useForm();

  const fetchDrivers = useCallback(async () => {
    const res = await fleetApi.listDrivers({ page: 1, limit: 100 });
    if (res.success && res.data) {
      return unwrapList<unknown>(res.data, ["drivers", "data", "items"]).map(
        normalizeDriver
      );
    }
    return null;
  }, []);

  const loadDrivers = useCallback(async () => {
    if (!canAccess) return;
    setLoading(true);
    try {
      const list = await fetchDrivers();
      if (list) setDrivers(list);
    } finally {
      setLoading(false);
    }
  }, [canAccess, fetchDrivers]);

  useEffect(() => {
    if (!canAccess) return;
    let active = true;
    (async () => {
      try {
        const list = await fetchDrivers();
        if (active && list) setDrivers(list);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [canAccess, fetchDrivers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return drivers;
    return drivers.filter(
      (d) =>
        d.fullName.toLowerCase().includes(q) ||
        d.licenseNumber.toLowerCase().includes(q) ||
        d.contactNumber.includes(q) ||
        (d.assignedVehicleNumber ?? "").toLowerCase().includes(q)
    );
  }, [drivers, search]);

  const handleActionSubmit = async () => {
    if (!actionTarget || !canReview) return;
    const values = await form.validateFields();
    setSubmitting(true);
    try {
      const nextStatus = actionTarget.action === "APPROVE" ? "ACTIVE" : "BLOCKED";
      const nextTqms = actionTarget.action === "APPROVE" ? "VERIFIED" : "REJECTED";
      const res = await fleetApi.updateDriver(actionTarget.driver.driverId, {
        status: nextStatus,
        tqmsStatus: nextTqms,
      });
      if (res.success) {
        message.success(
          actionTarget.action === "APPROVE"
            ? `Driver ${actionTarget.driver.fullName} verified`
            : `Driver ${actionTarget.driver.fullName} rejected (${values.reason})`
        );
        setActionTarget(null);
        form.resetFields();
        await loadDrivers();
      } else {
        message.error(res.error?.message || "Failed to update driver status");
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!canAccess) {
    return (
      <AccessRestrictedCard subtitle="You do not have permission to access TQMS Drivers." />
    );
  }

  const columns: ColumnsType<DriverDto> = [
    {
      title: "Driver Name",
      dataIndex: "fullName",
      key: "fullName",
      render: (val: string) => <Typography.Text strong>{val}</Typography.Text>,
    },
    {
      title: "Contact Number",
      dataIndex: "contactNumber",
      key: "contactNumber",
    },
    {
      title: "License Number",
      dataIndex: "licenseNumber",
      key: "licenseNumber",
    },
    {
      title: "License Expiry",
      dataIndex: "licenseExpiry",
      key: "licenseExpiry",
      render: (val?: string | null) => formatDualDate(val),
    },
    {
      title: "Assigned Vehicle",
      dataIndex: "assignedVehicleNumber",
      key: "assignedVehicleNumber",
      render: (val?: string | null) => val || "Unassigned",
    },
    {
      title: "TQMS Status",
      dataIndex: "tqmsStatus",
      key: "tqmsStatus",
      render: (val?: string) => (
        <Tag color={val === "VERIFIED" ? "success" : val === "REJECTED" ? "error" : "warning"}>
          {val || "PENDING"}
        </Tag>
      ),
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
      render: (_, record) => (
        <Space size={4}>
          <Button
            type="link"
            size="small"
            icon={<EyeOutlined />}
            style={{ color: color.PRIMARY, fontWeight: 600 }}
            onClick={() => setSelectedDriver(record)}
          >
            View
          </Button>
          {canReview && record.tqmsStatus !== "VERIFIED" && (
            <Button
              type="link"
              size="small"
              icon={<CheckCircleOutlined />}
              style={{ color: color.SUCCESS, fontWeight: 600 }}
              onClick={() => {
                form.resetFields();
                setActionTarget({ driver: record, action: "APPROVE" });
              }}
            >
              Verify
            </Button>
          )}
          {canReview && (
            <Button
              type="link"
              size="small"
              danger
              icon={<CloseCircleOutlined />}
              onClick={() => {
                form.resetFields();
                setActionTarget({ driver: record, action: "REJECT" });
              }}
            >
              Reject
            </Button>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="TQMS Drivers"
        subtitle="Verify driver license credentials and TQMS onboarding status"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "TQMS Drivers" }]}
      />

      <DataTable<DriverDto>
        rowKey="driverId"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        searchValue={search}
        searchPlaceholder="Search driver name, license, phone..."
        onSearchChange={setSearch}
        onRefresh={() => void loadDrivers()}
      />

      <Drawer
        open={Boolean(selectedDriver)}
        title="Driver TQMS Details"
        width={480}
        onClose={() => setSelectedDriver(null)}
      >
        {selectedDriver && (
          <Descriptions column={1} bordered size="small">
            <Descriptions.Item label="Full Name">{selectedDriver.fullName}</Descriptions.Item>
            <Descriptions.Item label="Contact Number">{selectedDriver.contactNumber}</Descriptions.Item>
            <Descriptions.Item label="Email">{selectedDriver.email || "—"}</Descriptions.Item>
            <Descriptions.Item label="License Number">{selectedDriver.licenseNumber}</Descriptions.Item>
            <Descriptions.Item label="License Expiry">
              {formatDualDate(selectedDriver.licenseExpiry)}
            </Descriptions.Item>
            <Descriptions.Item label="Citizenship Number">
              {selectedDriver.citizenshipNumber || "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Vehicle Owner">
              {selectedDriver.vehicleOwnerName || "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Assigned Vehicle">
              {selectedDriver.assignedVehicleNumber || "Unassigned"}
            </Descriptions.Item>
            <Descriptions.Item label="TQMS Status">
              <StatusTag status={selectedDriver.tqmsStatus || "PENDING"} />
            </Descriptions.Item>
            <Descriptions.Item label="Status">
              <StatusTag status={selectedDriver.status} />
            </Descriptions.Item>
          </Descriptions>
        )}
      </Drawer>

      <Modal
        open={Boolean(actionTarget)}
        title={
          actionTarget?.action === "APPROVE" ? "Verify Driver" : "Reject Driver Verification"
        }
        onCancel={() => setActionTarget(null)}
        onOk={() => void handleActionSubmit()}
        confirmLoading={submitting}
        okButtonProps={{ danger: actionTarget?.action === "REJECT" }}
        okText={actionTarget?.action === "APPROVE" ? "Verify" : "Reject"}
        centered
      >
        <Form form={form} layout="vertical" style={{ marginTop: 12 }}>
          <p>
            Driver: <strong>{actionTarget?.driver.fullName}</strong> (License:{" "}
            {actionTarget?.driver.licenseNumber})
          </p>
          <Form.Item
            name="reason"
            label={actionTarget?.action === "APPROVE" ? "Remarks (optional)" : "Rejection Reason"}
            rules={
              actionTarget?.action === "REJECT"
                ? [{ required: true, min: 5, message: "Please provide a rejection reason (min 5 chars)" }]
                : []
            }
          >
            <Input.TextArea rows={3} placeholder="Enter verification remarks or reason..." />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}

export default TqmsDriverListView;
