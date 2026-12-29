"use client";

import React, { useEffect, useState } from "react";
import { EditOutlined } from "@ant-design/icons";
import { Button, Card, Descriptions, Space, Tag } from "antd";
import type { DescriptionsProps } from "antd";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import { useAppStore } from "@/core/store/useAppStore";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import AccessRestrictedCard from "./AccessRestrictedCard";
import { normalizePlatformUser, type NormalizedPlatformUser } from "./normalizers";

export function UserDetailsView({ userId }: { userId: string }) {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const canDetail = hasPermission(userProfile, "user:detail");
  const canEdit = hasPermission(userProfile, "user:update");
  const [user, setUser] = useState<NormalizedPlatformUser | null>(null);
  const [loading, setLoading] = useState(canDetail);

  useEffect(() => {
    if (!canDetail) return;
    let active = true;
    const load = async () => {
      try {
        let res = await bffProxy<unknown>(`users/get-user/${userId}`);
        if (!res.success || !res.data) {
          res = await bffProxy<unknown>(`users/platform-admin/${userId}`);
        }
        if (active && res.success && res.data) {
          setUser(normalizePlatformUser(res.data));
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [canDetail, userId]);

  if (!canDetail) {
    return (
      <AccessRestrictedCard subtitle="You do not have permission (user:detail) to view user details." />
    );
  }

  const fullName = user
    ? [user.firstName, user.middleName, user.lastName].filter(Boolean).join(" ") || "Users Details"
    : "Users Details";

  return (
    <div>
      <PageHeader
        title="Users Details"
        subtitle={user?.email || fullName}
        showBack
        backHref="/users"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Users", href: "/users" },
          { title: fullName },
        ]}
        extra={
          canEdit && (
            <Button
              type="primary"
              icon={<EditOutlined />}
              onClick={() => router.push(`/users/edit/${userId}`)}
            >
              Edit User
            </Button>
          )
        }
      />

      <Card loading={loading} style={{ borderRadius: 12 }}>
        {user && (() => {
          const staffRecord = user.staff as
            | (typeof user.staff & {
                shipperUser?: {
                  firstName?: string;
                  middleName?: string;
                  lastName?: string;
                  contactNumber?: string;
                  email?: string;
                };
              })
            | undefined;

          const items: DescriptionsProps["items"] = [
            { key: "firstName", label: "First Name", children: user.firstName || "—" },
            { key: "middleName", label: "Middle Name", children: user.middleName || "—" },
            { key: "lastName", label: "Last Name", children: user.lastName || "—" },
            { key: "email", label: "Email", children: user.email || "—" },
            { key: "contactNumber", label: "Contact Number", children: user.contactNumber || "—" },
            {
              key: "roles",
              label: "Assigned Roles",
              children: (
                <Space wrap>
                  {(user.roles ?? []).map((r) => (
                    <Tag key={r.roleId} color="orange">
                      {r.roleName}
                    </Tag>
                  ))}
                </Space>
              ),
            },
            ...(staffRecord
              ? [
                  {
                    key: "shipperName",
                    label: "Shipper Name",
                    children:
                      user.shipperName ||
                      [
                        staffRecord.shipperUser?.firstName,
                        staffRecord.shipperUser?.middleName,
                        staffRecord.shipperUser?.lastName,
                      ]
                        .filter(Boolean)
                        .join(" ") ||
                      "—",
                  },
                  {
                    key: "shipperContact",
                    label: "Shipper Contact Number",
                    children: staffRecord.shipperUser?.contactNumber || "—",
                  },
                  {
                    key: "shipperEmail",
                    label: "Shipper Email",
                    children: staffRecord.shipperUser?.email || "—",
                  },
                ]
              : []),
          ];
          return <Descriptions bordered column={{ xs: 1, sm: 2 }} items={items} />;
        })()}
      </Card>
    </div>
  );
}

export default UserDetailsView;
