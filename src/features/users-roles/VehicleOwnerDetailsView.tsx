"use client";

import React, { useEffect, useState } from "react";
import { EditOutlined } from "@ant-design/icons";
import { Button, Card, Descriptions, Space, Switch, Table, Tabs, Tag } from "antd";
import type { DescriptionsProps } from "antd";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import type { VehicleDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import AccessRestrictedCard from "./AccessRestrictedCard";
import {
  normalizeDriver,
  normalizeVehicleOwner,
  type NormalizedDriver,
  type NormalizedVehicleOwner,
} from "./normalizers";
import { formatDateTime, unwrapList } from "./utils";

interface PointLogRow {
  id?: number;
  pointId?: number;
  totalAmount?: number;
  amount?: number;
  pointValue?: number;
  updatedPointValue?: number;
  updatedValue?: number;
  created_at?: string;
  transactionDate?: string;
  transactionType?: string;
  paymentMethod?: string;
  remarks?: string;
}

export function VehicleOwnerDetailsView({ ownerId }: { ownerId: string }) {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const canDetail = hasPermission(userProfile, [
    "vehicle_owner:detail",
    "vehicle_owner:list_all",
  ]);
  const canEdit = hasPermission(userProfile, "vehicle_owner:update");

  const [owner, setOwner] = useState<NormalizedVehicleOwner | null>(null);
  const [vehicles, setVehicles] = useState<VehicleDto[]>([]);
  const [drivers, setDrivers] = useState<NormalizedDriver[]>([]);
  const [points, setPoints] = useState<PointLogRow[]>([]);
  const [loading, setLoading] = useState(canDetail);
  const [togglingContract, setTogglingContract] = useState(false);

  useEffect(() => {
    if (!canDetail) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [userRes, ownersRes, vehRes, drvRes] = await Promise.all([
          bffProxy<unknown>(`users/get-user/${ownerId}`),
          bffProxy<unknown>("auth/vehicle-owners", { query: { page: 1, limit: 100 } }),
          bffProxy<unknown>("vehicle", { query: { page: 1, limit: 50 } }),
          bffProxy<unknown>("users/drivers", { query: { page: 1, limit: 50 } }),
        ]);

        if (!active) return;
        let resolvedOwner: NormalizedVehicleOwner | null = null;
        if (userRes.success && userRes.data) {
          resolvedOwner = normalizeVehicleOwner(userRes.data);
        } else if (ownersRes.success && ownersRes.data) {
          const list = unwrapList<unknown>(ownersRes.data, [
            "vehicleOwners",
            "data",
            "items",
          ]).map(normalizeVehicleOwner);
          resolvedOwner =
            list.find(
              (o) =>
                String(o.vehicleOwnerId) === String(ownerId) ||
                String(o.userId) === String(ownerId)
            ) ?? null;
        }

        if (resolvedOwner) {
          setOwner(resolvedOwner);
          const targetOwnerId = resolvedOwner.vehicleOwnerId;
          const targetUserId = resolvedOwner.userId || resolvedOwner.vehicleOwnerId;

          if (vehRes.success && vehRes.data) {
            setVehicles(
              unwrapList<VehicleDto>(vehRes.data, ["vehicles", "items", "data"]).filter(
                (v) => v.vehicleOwnerId === targetOwnerId || !v.vehicleOwnerId
              )
            );
          }
          if (drvRes.success && drvRes.data) {
            setDrivers(
              unwrapList<unknown>(drvRes.data, ["drivers", "data", "items"])
                .map(normalizeDriver)
                .filter((d) => d.vehicleOwnerId === targetOwnerId)
            );
          }

          const ptRes = await bffProxy<unknown>(`payment/point/${targetUserId}`, {
            query: { page: 1, limit: 20 },
          });
          if (active && ptRes.success && ptRes.data) {
            setPoints(unwrapList<PointLogRow>(ptRes.data, ["points", "data", "items"]));
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [canDetail, ownerId]);

  const handleToggleContract = async (checked: boolean) => {
    if (!owner) return;
    setTogglingContract(true);
    try {
      const targetUserId = owner.userId || owner.vehicleOwnerId;
      const res = await bffProxy(`users/contract-owner/${targetUserId}`, {
        method: "PUT",
        body: { contractOwner: checked },
      });
      if (res.success) {
        setOwner({ ...owner, contractOwner: checked });
        message.success("Contract vehicle owner status updated.");
      } else {
        message.error(res.error?.message ?? "Failed to update contract status.");
      }
    } finally {
      setTogglingContract(false);
    }
  };

  if (!canDetail) {
    return (
      <AccessRestrictedCard subtitle="You do not have permission (vehicle_owner:detail) to view vehicle owner details." />
    );
  }

  const title = owner?.companyName || owner?.fullName || `Vehicle Owner #${ownerId}`;

  return (
    <div>
      <PageHeader
        title="Vehicle Owner Details"
        subtitle={owner?.email || title}
        showBack
        backHref="/vehicle-owner"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Vehicle Owner", href: "/vehicle-owner" },
          { title },
        ]}
        extra={
          canEdit && (
            <Space>
              {owner && (
                <Space>
                  <span style={{ fontSize: 13 }}>Contract Owner:</span>
                  <Switch
                    checked={owner.contractOwner}
                    loading={togglingContract}
                    onChange={(c) => void handleToggleContract(c)}
                  />
                </Space>
              )}
              <Button
                type="primary"
                icon={<EditOutlined />}
                onClick={() => router.push(`/vehicle-owner/edit/${ownerId}`)}
              >
                Edit Vehicle Owner
              </Button>
            </Space>
          )
        }
      />

      <Card loading={loading} style={{ borderRadius: 12 }}>
        <Tabs
          items={[
            {
              key: "overview",
              label: "Owner Details",
              children: owner && (() => {
                const items: DescriptionsProps["items"] = [
                  {
                    key: "category",
                    label: "Business Type",
                    children:
                      owner.vehicleOwnerCategory ||
                      (owner.companyName ? "COMPANY" : "INDIVIDUAL"),
                  },
                  {
                    key: "companyName",
                    label: "Company Name",
                    children: owner.companyName ?? "Individual Owner",
                  },
                  { key: "fullName", label: "Full Name", children: owner.fullName },
                  { key: "email", label: "Email", children: owner.email || "—" },
                  {
                    key: "contact",
                    label: "Contact Number",
                    children: owner.contactNumber || "—",
                  },
                  {
                    key: "companyContact",
                    label: "Company Contact Number",
                    children: owner.companyContactNumber || "—",
                  },
                  {
                    key: "state",
                    label: "State",
                    children: owner.userAddress?.state || "—",
                  },
                  {
                    key: "district",
                    label: "District",
                    children: owner.userAddress?.district || "—",
                  },
                  {
                    key: "localLevel",
                    label: "Local Level",
                    children: owner.userAddress?.localLevel || "—",
                  },
                  {
                    key: "streetAddress",
                    label: "Street Address",
                    children: owner.userAddress?.streetAddress || "—",
                  },
                  { key: "pan", label: "PAN Number", children: owner.panNumber ?? "—" },
                  {
                    key: "points",
                    label: "Points Balance",
                    children: <Tag color="gold">{owner.pointsBalance} Points</Tag>,
                  },
                  {
                    key: "status",
                    label: "Status",
                    children: <StatusTag status={owner.status} />,
                  },
                  {
                    key: "tqms",
                    label: "TQMS Verified",
                    children: (
                      <StatusTag status={owner.tqmsVerified ? "VERIFIED" : "PENDING"} />
                    ),
                  },
                ];
                return (
                  <>
                    <Descriptions bordered column={{ xs: 1, sm: 2 }} items={items} />
                    {owner.contactPerson && owner.contactPerson.length > 0 && (
                      <div style={{ marginTop: 20 }}>
                        <Table
                          rowKey={(r) => r.key || r.contactNumber}
                          pagination={false}
                          bordered
                          dataSource={owner.contactPerson}
                          columns={[
                            { title: "Contact Name", dataIndex: "name", key: "name" },
                            {
                              title: "Contact Number",
                              dataIndex: "contactNumber",
                              key: "contactNumber",
                            },
                            {
                              title: "Designation",
                              dataIndex: "designation",
                              key: "designation",
                            },
                            { title: "Email", dataIndex: "email", key: "email" },
                          ]}
                        />
                      </div>
                    )}
                  </>
                );
              })(),
            },
            {
              key: "vehicles",
              label: `Vehicles (${vehicles.length})`,
              children: (
                <DataTable<VehicleDto>
                  rowKey="vehicleId"
                  dataSource={vehicles}
                  columns={[
                    { title: "Vehicle Number", dataIndex: "vehicleNumber", key: "vehicleNumber" },
                    { title: "Type", dataIndex: "vehicleTypeName", key: "vehicleTypeName" },
                    {
                      title: "Subscription",
                      dataIndex: "subscriptionPlanName",
                      key: "subscriptionPlanName",
                      render: (p?: string | null) => <Tag color="blue">{p ?? "Basic"}</Tag>,
                    },
                    {
                      title: "Approval",
                      dataIndex: "approvalStatus",
                      key: "approvalStatus",
                      render: (s: string) => <StatusTag status={s} />,
                    },
                    {
                      title: "Action",
                      key: "action",
                      render: (_, v) => (
                        <Link href={`/vehicle/details/${v.vehicleId}`}>
                          <Button type="link" size="small">
                            View Details
                          </Button>
                        </Link>
                      ),
                    },
                  ]}
                />
              ),
            },
            {
              key: "drivers",
              label: `Drivers (${drivers.length})`,
              children: (
                <DataTable<NormalizedDriver>
                  rowKey="driverId"
                  dataSource={drivers}
                  columns={[
                    { title: "Driver Name", dataIndex: "fullName", key: "fullName" },
                    { title: "Contact", dataIndex: "contactNumber", key: "contactNumber" },
                    { title: "License", dataIndex: "licenseNumber", key: "licenseNumber" },
                    {
                      title: "Status",
                      dataIndex: "status",
                      key: "status",
                      render: (s: string) => <StatusTag status={s} />,
                    },
                  ]}
                />
              ),
            },
            {
              key: "points",
              label: `Point Purchase Records (${points.length})`,
              children: (
                <DataTable<PointLogRow>
                  rowKey={(r) => String(r.pointId ?? r.id ?? Math.random())}
                  dataSource={points}
                  columns={[
                    {
                      title: "Amount",
                      key: "amount",
                      render: (_, r) => r.totalAmount ?? r.amount ?? 0,
                    },
                    { title: "Point Value", dataIndex: "pointValue", key: "pointValue" },
                    {
                      title: "Updated Value",
                      key: "updatedValue",
                      render: (_, r) => r.updatedPointValue ?? r.updatedValue ?? 0,
                    },
                    {
                      title: "Transaction Date",
                      key: "date",
                      render: (_, r) => formatDateTime(r.created_at ?? r.transactionDate),
                    },
                    {
                      title: "Remarks",
                      key: "remarks",
                      render: (_, r) =>
                        r.remarks || r.transactionType?.toUpperCase() || "—",
                    },
                  ]}
                />
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
}

export default VehicleOwnerDetailsView;
