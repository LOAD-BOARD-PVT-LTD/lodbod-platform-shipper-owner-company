"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Button, Card, Checkbox, Col, Form, Input, Row, Skeleton, Space, Tag, Typography } from "antd";
import { useRouter } from "next/navigation";
import { hasPermission, isShipper, isStaff } from "@/core/auth/rbac";
import type { RoleDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message, appNotification as notification } from "@/core/theme/feedback";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import AccessRestrictedCard from "./AccessRestrictedCard";
import {
  groupPermissionsByResource,
  parsePermissionStrings,
  type PermissionMatrixItem,
} from "./utils";

const STAFF_ALLOWED = new Set([
  "user",
  "order",
  "role",
  "bid_request",
  "shipment_tracking_report",
  "shipment_calendar_report",
  "shipment_dispatch_report",
  "trip",
]);

const ADMIN_NOT_ALLOWED = new Set([
  "shipment_tracking_report",
  "shipment_calendar_report",
  "shipment_dispatch_report",
]);

const ACCOUNT_DELETION_REQUIRED = new Set([
  "vehicle_owner:detail",
  "driver:detail",
  "vehicle:list_all",
]);

export function RoleCreateView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const canCreate = hasPermission(userProfile, "role:create");
  const canUpdateMatrix = hasPermission(userProfile, "role:update");
  const staffOrShipper = isShipper(userProfile) || isStaff(userProfile);
  const shipmentTracking = staffOrShipper
    ? Boolean(userProfile?.tripAccess || userProfile?.user?.staff?.shipperTripAccess)
    : false;

  const [form] = Form.useForm();
  const [allPerms, setAllPerms] = useState<PermissionMatrixItem[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [loading, setLoading] = useState(canCreate);
  const [submitting, setSubmitting] = useState(false);
  const [pendingDeletionPerm, setPendingDeletionPerm] = useState<PermissionMatrixItem | null>(
    null
  );

  useEffect(() => {
    if (!canCreate) return;
    let active = true;
    const load = async () => {
      try {
        const res = await bffProxy<unknown>("roles/permissions");
        if (active && res.success && res.data) {
          setAllPerms(parsePermissionStrings(res.data));
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [canCreate]);

  const grouped = useMemo(() => groupPermissionsByResource(allPerms), [allPerms]);

  const visibleResources = useMemo(() => {
    return Object.keys(grouped)
      .filter((res) => {
        if (staffOrShipper) {
          if (res === "trip" && !shipmentTracking) return false;
          return STAFF_ALLOWED.has(res);
        }
        return !ADMIN_NOT_ALLOWED.has(res);
      })
      .sort((a, b) => {
        const labelA = a === "re_bid" ? "FIX_RATE" : a.toUpperCase();
        const labelB = b === "re_bid" ? "FIX_RATE" : b.toUpperCase();
        return labelA.localeCompare(labelB);
      });
  }, [grouped, staffOrShipper, shipmentTracking]);

  const togglePermission = (perm: PermissionMatrixItem, confirmedDeletion = false) => {
    if (!staffOrShipper && !canUpdateMatrix) return;

    const exists = selectedKeys.includes(perm.key);
    const hasDeletionPerm = selectedKeys.includes("account_deletion_request:list_all");

    if (!exists && perm.key === "account_deletion_request:list_all" && !confirmedDeletion) {
      setPendingDeletionPerm(perm);
      return;
    }

    if (exists && hasDeletionPerm && ACCOUNT_DELETION_REQUIRED.has(perm.key)) {
      notification.warning({
        message: "Dependency Locked",
        description:
          "Cannot remove this permission while Account Deletion Request LIST permission is enabled.",
      });
      return;
    }

    const resourcePerms = grouped[perm.resource] ?? [];
    const next = new Set(selectedKeys);

    if (exists) {
      if (
        perm.action === "list_all" &&
        perm.actionLabel !== "access" &&
        resourcePerms.some((p) => p.key !== perm.key && next.has(p.key))
      ) {
        notification.warning({
          message: "Dependency Required",
          description:
            "Cannot remove LIST permission without removing other permissions of the same resource.",
        });
        return;
      }
      if (
        perm.action === "detail" &&
        resourcePerms.some(
          (p) =>
            next.has(p.key) &&
            (p.action === "update" || (p.action === "delete" && p.resource === "bid_request"))
        )
      ) {
        notification.warning({
          message: "Dependency Required",
          description:
            "Cannot remove DETAIL permission without removing UPDATE/DELETE permissions of the same resource.",
        });
        return;
      }

      if (perm.actionLabel === "access") {
        resourcePerms.forEach((p) => next.delete(p.key));
      } else {
        next.delete(perm.key);
      }
    } else {
      next.add(perm.key);
      if (perm.actionLabel === "access") {
        resourcePerms.forEach((p) => next.add(p.key));
      } else if (["detail", "update", "create", "delete"].includes(perm.action)) {
        const listPerm = resourcePerms.find((p) => p.action === "list_all");
        if (listPerm) next.add(listPerm.key);
        if (
          perm.action === "update" ||
          (perm.action === "delete" && perm.resource === "bid_request")
        ) {
          const detailPerm = resourcePerms.find((p) => p.action === "detail");
          if (detailPerm) next.add(detailPerm.key);
        }
      }
      if (perm.key === "account_deletion_request:list_all") {
        ACCOUNT_DELETION_REQUIRED.forEach((req) => next.add(req));
      }
    }

    setSelectedKeys(Array.from(next));
  };

  const handleSubmit = async (values: { roleName: string }) => {
    if (selectedKeys.length === 0) {
      notification.error({
        message: "Selection Required",
        description: "Please select permissions to assign.",
      });
      return;
    }

    setSubmitting(true);
    try {
      const selectedItems = allPerms.filter((p) => selectedKeys.includes(p.key));
      const allNumericIds =
        selectedItems.length === selectedKeys.length &&
        selectedItems.every((p) => typeof p.permissionId === "number");

      const res = await bffProxy<RoleDto>("roles", {
        method: "POST",
        body: {
          roleName: values.roleName.trim(),
          permissions: allNumericIds
            ? selectedItems.map((p) => p.permissionId)
            : selectedKeys,
        },
      });
      if (res.success) {
        message.success("Role created successfully!");
        router.push("/roles");
      } else {
        message.error(res.error?.message ?? "Failed to create role.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!canCreate) {
    return (
      <AccessRestrictedCard subtitle="You do not have permission (role:create) to create roles." />
    );
  }

  return (
    <div>
      <PageHeader
        title="Create Roles"
        subtitle="Track, manage and create roles."
        showBack
        backHref="/roles"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Roles", href: "/roles" },
          { title: "Create" },
        ]}
        extra={<Tag color="orange">{selectedKeys.length} selected</Tag>}
      />

      <Form form={form} layout="vertical" onFinish={(v) => void handleSubmit(v)}>
        <Card style={{ borderRadius: 12, marginBottom: 16 }}>
          <Row gutter={16}>
            <Col xs={24} md={12} lg={8}>
              <Form.Item
                name="roleName"
                label="Roles"
                rules={[{ required: true, message: "Please input roles!" }]}
              >
                <Input placeholder="Enter role name" />
              </Form.Item>
            </Col>
          </Row>
        </Card>

        <Typography.Title level={5} style={{ marginBottom: 12 }}>
          Assign Role And Permissions
        </Typography.Title>

        {loading ? (
          <Skeleton active paragraph={{ rows: 10 }} />
        ) : (
          <Row gutter={[16, 16]}>
            {visibleResources.map((resource) => {
              const perms = (grouped[resource] ?? []).filter(
                (p) =>
                  (resource !== "order" || p.action === "list_all") &&
                  (resource !== "vehicle_category" ||
                    (p.action !== "update" && p.action !== "delete")) &&
                  (resource !== "vehicle_owner" || p.action !== "delete") &&
                  (resource !== "vehicle" || p.action !== "delete") &&
                  (resource !== "driver" || p.action !== "delete")
              );
              if (perms.length === 0) return null;
              const heading = resource === "re_bid" ? "FIX_RATE" : resource.toUpperCase();
              return (
                <Col xs={24} sm={12} md={8} lg={6} key={resource}>
                  <Card
                    size="small"
                    title={
                      <Typography.Text strong style={{ fontSize: 13 }}>
                        {heading}
                      </Typography.Text>
                    }
                    style={{ height: "100%", borderRadius: 10 }}
                  >
                    <Space direction="vertical" size={6}>
                      {perms.map((perm) => (
                        <Checkbox
                          key={perm.key}
                          checked={selectedKeys.includes(perm.key)}
                          disabled={!staffOrShipper && !canUpdateMatrix}
                          onChange={() => togglePermission(perm)}
                        >
                          {perm.actionLabel.charAt(0).toUpperCase() + perm.actionLabel.slice(1)}
                        </Checkbox>
                      ))}
                    </Space>
                  </Card>
                </Col>
              );
            })}
          </Row>
        )}

        <div style={{ marginTop: 20, display: "flex", gap: 10 }}>
          <Button onClick={() => router.push("/roles")}>Cancel</Button>
          <Button type="primary" htmlType="submit" loading={submitting}>
            Create Role
          </Button>
        </div>
      </Form>

      <ConfirmModal
        open={Boolean(pendingDeletionPerm)}
        title="Enable Account Deletion Permissions?"
        description="Granting User Deletion permission will automatically enable Vehicle Owner Detail and List, Driver Detail and List, and Vehicle List permissions. Do you want to continue?"
        confirmText="Continue"
        onConfirm={() => {
          if (pendingDeletionPerm) {
            togglePermission(pendingDeletionPerm, true);
          }
          setPendingDeletionPerm(null);
        }}
        onCancel={() => setPendingDeletionPerm(null)}
      />
    </div>
  );
}

export default RoleCreateView;
