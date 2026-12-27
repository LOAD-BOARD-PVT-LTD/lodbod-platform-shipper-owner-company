"use client";

import React, { useEffect, useState } from "react";
import { EditOutlined } from "@ant-design/icons";
import { Button, Card, Descriptions, Space, Tag } from "antd";
import type { DescriptionsProps } from "antd";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import type { UserEntity } from "@/core/contracts/auth";
import { useAppStore } from "@/core/store/useAppStore";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import AccessRestrictedCard from "./AccessRestrictedCard";

export function UserDetailsView({ userId }: { userId: string }) {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const canDetail = hasPermission(userProfile, "user:detail");
  const canEdit = hasPermission(userProfile, "user:update");
  const [user, setUser] = useState<UserEntity | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!canDetail) return;
    let active = true;
    const load = async () => {
      try {
        const res = await bffProxy<UserEntity>(`users/${userId}`);
        if (active && res.success && res.data) {
          setUser(res.data);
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
    ? [user.firstName, user.middleName, user.lastName].filter(Boolean).join(" ")
    : "User Details";

  return (
    <div>
      <PageHeader
        title={fullName}
        subtitle={user?.email}
        showBack
        backHref="/users"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Users", href: "/users" },
          { title: `User #${userId}` },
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

      <Card loading={loading} style={{ borderRadius: 10 }}>
        {user && (() => {
          const items: DescriptionsProps["items"] = [
            { key: "fullName", label: "Full Name", children: fullName },
            { key: "username", label: "Username", children: user.username ?? user.email },
            { key: "email", label: "Email", children: user.email },
            { key: "contactNumber", label: "Contact Number", children: user.contactNumber },
            { key: "address", label: "Address", children: user.address ?? "—" },
            {
              key: "approvalStatus",
              label: "Approval Status",
              children: <StatusTag status={user.isApproved ? "APPROVED" : "PENDING"} />,
            },
            {
              key: "roles",
              label: "Assigned Roles",
              children: (
                <Space wrap>
                  {(user.roles ?? []).map((r) => (
                    <Tag key={r.roleId} color="orange">
                      {r.roleName} ({r.roleCode})
                    </Tag>
                  ))}
                </Space>
              ),
            },
            {
              key: "company",
              label: "Company",
              children: user.company?.companyName ?? "—",
            },
            ...(user.staff
              ? [
                  {
                    key: "designation",
                    label: "Designation",
                    children: user.staff.designation ?? "—",
                  },
                  {
                    key: "tripAccess",
                    label: "Trip Access",
                    children: (
                      <StatusTag status={user.staff.shipperTripAccess ? "ACTIVE" : "INACTIVE"} />
                    ),
                  },
                ]
              : []),
            {
              key: "permissions",
              label: "Permissions",
              span: { xs: 1, sm: 2 },
              children: (
                <Space wrap size={[4, 6]}>
                  {(user.permissions ?? []).map((p) => (
                    <Tag key={p}>{p}</Tag>
                  ))}
                </Space>
              ),
            },
          ];
          return <Descriptions bordered column={{ xs: 1, sm: 2 }} items={items} />;
        })()}
      </Card>
    </div>
  );
}

export default UserDetailsView;
