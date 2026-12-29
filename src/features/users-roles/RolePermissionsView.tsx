"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Button, Card, Checkbox, Col, Row, Skeleton, Space, Tag, Typography } from "antd";
import { useRouter } from "next/navigation";
import { hasPermission, isPlatformAdmin } from "@/core/auth/rbac";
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

export function RolePermissionsView({ roleId }: { roleId: string }) {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const [role, setRole] = useState<RoleDto | null>(null);
  const [allPerms, setAllPerms] = useState<PermissionMatrixItem[]>([]);
  const [rolePermIdsByKey, setRolePermIdsByKey] = useState<Record<string, number>>({});
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const canViewMatrix = hasPermission(userProfile, ["role:update", "role:list_all", "role:detail"]);
  const [loading, setLoading] = useState(canViewMatrix);
  const [saving, setSaving] = useState(false);
  const [pendingDeletionPerm, setPendingDeletionPerm] = useState<PermissionMatrixItem | null>(
    null
  );

  const canUpdate = hasPermission(userProfile, "role:update");
  const isOwnRole = userProfile?.user?.roles?.some((r) => r.roleCode === role?.roleCode) ?? false;

  useEffect(() => {
    if (!canViewMatrix) return;
    let active = true;
    const load = async () => {
      try {
        const [roleRes, permsRes] = await Promise.all([
          bffProxy<RoleDto>(`roles/${roleId}`),
          bffProxy<unknown>("roles/permissions"),
        ]);
        if (!active) return;
        if (roleRes.success && roleRes.data) {
          setRole(roleRes.data);
          const rawPerms = (roleRes.data as RoleDto & { __permissions__?: unknown[] })
            .permissions ??
            (roleRes.data as RoleDto & { __permissions__?: unknown[] }).__permissions__ ??
            [];
          const idMap: Record<string, number> = {};
          const keys = rawPerms
            .map((p) => {
              if (typeof p === "string") return p;
              if (p && typeof p === "object") {
                const obj = p as { permissionId?: number; id?: number; resource?: string; action?: string };
                if (obj.resource && obj.action) {
                  const key = `${obj.resource}:${obj.action}`;
                  const pid = obj.permissionId ?? obj.id;
                  if (typeof pid === "number") {
                    idMap[key] = pid;
                  }
                  return key;
                }
              }
              return "";
            })
            .filter(Boolean);
          setRolePermIdsByKey(idMap);
          setSelectedKeys(keys);
        }
        if (permsRes.success && permsRes.data) {
          setAllPerms(parsePermissionStrings(permsRes.data));
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [canViewMatrix, roleId]);

  const grouped = useMemo(() => groupPermissionsByResource(allPerms), [allPerms]);
  const isStaffRole = Boolean(role?.roleCode?.startsWith("STAFF_"));

  const visibleResources = useMemo(() => {
    return Object.keys(grouped)
      .filter((res) => (isStaffRole ? STAFF_ALLOWED.has(res) : !ADMIN_NOT_ALLOWED.has(res)))
      .sort((a, b) => {
        const labelA = a === "re_bid" ? "FIX_RATE" : a.toUpperCase();
        const labelB = b === "re_bid" ? "FIX_RATE" : b.toUpperCase();
        return labelA.localeCompare(labelB);
      });
  }, [grouped, isStaffRole]);

  const togglePermission = (perm: PermissionMatrixItem, confirmedDeletion = false) => {
    if (!canUpdate || isOwnRole) return;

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
            "Remove detail/create/update/delete permissions on this resource before removing LIST.",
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
            "Remove update/delete permissions on this resource before removing DETAIL.",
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

  const handleSave = async () => {
    if (selectedKeys.length === 0) {
      notification.error({
        message: "Selection Required",
        description: "Please select at least one permission to assign.",
      });
      return;
    }
    setSaving(true);
    try {
      const permIdByKey = new Map<string, number>(
        Object.entries(rolePermIdsByKey).map(([k, v]) => [k, v])
      );
      for (const p of allPerms) {
        if (typeof p.permissionId === "number") {
          permIdByKey.set(p.key, p.permissionId);
        }
      }
      const mappedIds = selectedKeys
        .map((k) => permIdByKey.get(k))
        .filter((id): id is number => typeof id === "number");
      const permissionsPayload =
        permIdByKey.size > 0 && mappedIds.length > 0 ? mappedIds : selectedKeys;

      const res = await bffProxy("roles/assign-permissions", {
        method: "PUT",
        body: {
          roleId: Number(roleId),
          permissions: permissionsPayload,
        },
      });
      if (res.success) {
        message.success("Permissions updated successfully.");
        router.push("/roles");
      } else {
        message.error(res.error?.message ?? "Failed to update role permissions.");
      }
    } finally {
      setSaving(false);
    }
  };

  const showSaveButton =
    canUpdate &&
    !isOwnRole &&
    ((isPlatformAdmin(userProfile) && !isStaffRole) || !isPlatformAdmin(userProfile));

  if (!canViewMatrix) {
    return (
      <AccessRestrictedCard subtitle="You do not have permission (role:update or role:list_all) to inspect or modify role permissions." />
    );
  }

  return (
    <div>
      <PageHeader
        title="Assign Permissions"
        subtitle={role ? `${role.roleName} (${role.roleCode})` : "Configure RBAC matrix"}
        showBack
        backHref="/roles"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Roles", href: "/roles" },
          { title: role?.roleName ?? `Role #${roleId}` },
        ]}
        extra={
          <Space>
            <Tag color="orange">{selectedKeys.length} selected</Tag>
            {showSaveButton && (
              <Button type="primary" loading={saving} onClick={() => void handleSave()}>
                Update Role
              </Button>
            )}
          </Space>
        }
      />

      {loading ? (
        <Skeleton active paragraph={{ rows: 10 }} />
      ) : (
        <Row gutter={[16, 16]}>
          {visibleResources.map((resource) => {
            const perms = (grouped[resource] ?? []).filter(
              (p) => resource !== "order" || p.action === "list_all"
            );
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
                        disabled={!canUpdate || isOwnRole}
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

      <ConfirmModal
        open={Boolean(pendingDeletionPerm)}
        title="Enable Account Deletion Permissions?"
        description="Granting Account Deletion permission automatically enables Vehicle Owner Detail, Driver Detail, and Vehicle List permissions. Do you want to continue?"
        confirmText="Enable Permissions"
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

export default RolePermissionsView;
