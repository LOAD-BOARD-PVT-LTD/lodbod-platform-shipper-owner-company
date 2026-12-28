"use client";

import React, { useEffect, useState } from "react";
import { EditOutlined } from "@ant-design/icons";
import { Button, Card, Descriptions, Tabs, Tag } from "antd";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import type { DriverDto, VehicleDto, VehicleOwnerDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { normalizeDriver, normalizeVehicleOwner } from "./normalizers";
import { unwrapList } from "./utils";

export function VehicleOwnerDetailsView({ ownerId }: { ownerId: string }) {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const canEdit = hasPermission(userProfile, "vehicle_owner:update");
  const [owner, setOwner] = useState<VehicleOwnerDto | null>(null);
  const [vehicles, setVehicles] = useState<VehicleDto[]>([]);
  const [drivers, setDrivers] = useState<DriverDto[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [ownersRes, vehRes, drvRes] = await Promise.all([
          bffProxy<unknown>("auth/vehicle-owners"),
          bffProxy<unknown>("vehicle", { query: { page: 1, limit: 50 } }),
          bffProxy<unknown>("users/drivers", { query: { page: 1, limit: 50 } }),
        ]);
        let resolvedOwnerId = Number(ownerId);
        if (ownersRes.success && ownersRes.data) {
          const list = unwrapList<unknown>(ownersRes.data, ["vehicleOwners", "data", "items"]).map(
            normalizeVehicleOwner
          );
          const found = list.find(
            (o) =>
              String(o.vehicleOwnerId) === String(ownerId) ||
              String(o.userId) === String(ownerId)
          );
          if (found) {
            setOwner(found);
            resolvedOwnerId = found.vehicleOwnerId;
          }
        }
        if (vehRes.success && vehRes.data) {
          setVehicles(
            unwrapList<VehicleDto>(vehRes.data, ["vehicles", "items", "data"]).filter(
              (v) => v.vehicleOwnerId === resolvedOwnerId
            )
          );
        }
        if (drvRes.success && drvRes.data) {
          setDrivers(
            unwrapList<unknown>(drvRes.data, ["drivers", "data", "items"])
              .map(normalizeDriver)
              .filter((d) => d.vehicleOwnerId === resolvedOwnerId)
          );
        }
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [ownerId]);

  const title = owner?.companyName || owner?.fullName || `Vehicle Owner #${ownerId}`;

  return (
    <div>
      <PageHeader
        title={title}
        subtitle={owner?.email}
        showBack
        backHref="/vehicle-owner"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Vehicle Owners", href: "/vehicle-owner" },
          { title },
        ]}
        extra={
          canEdit && (
            <Button
              type="primary"
              icon={<EditOutlined />}
              onClick={() => router.push(`/vehicle-owner/edit/${ownerId}`)}
            >
              Edit Vehicle Owner
            </Button>
          )
        }
      />

      <Card loading={loading} style={{ borderRadius: 10 }}>
        <Tabs
          items={[
            {
              key: "overview",
              label: "Owner Details",
              children: owner && (
                <Descriptions bordered column={{ xs: 1, sm: 2 }}>
                  <Descriptions.Item label="Company Name">
                    {owner.companyName ?? "Individual Owner"}
                  </Descriptions.Item>
                  <Descriptions.Item label="Full Name">{owner.fullName}</Descriptions.Item>
                  <Descriptions.Item label="Email">{owner.email}</Descriptions.Item>
                  <Descriptions.Item label="Contact">{owner.contactNumber}</Descriptions.Item>
                  <Descriptions.Item label="PAN Number">{owner.panNumber ?? "—"}</Descriptions.Item>
                  <Descriptions.Item label="Points Balance">
                    <Tag color="gold">{owner.pointsBalance} pts</Tag>
                  </Descriptions.Item>
                  <Descriptions.Item label="Approval Status">
                    <StatusTag status={owner.status} />
                  </Descriptions.Item>
                  <Descriptions.Item label="TQMS Verified">
                    <StatusTag status={owner.tqmsVerified ? "VERIFIED" : "PENDING"} />
                  </Descriptions.Item>
                </Descriptions>
              ),
            },
            {
              key: "vehicles",
              label: `Fleet Vehicles (${vehicles.length})`,
              children: (
                <DataTable<VehicleDto>
                  rowKey="vehicleId"
                  dataSource={vehicles}
                  columns={[
                    { title: "Vehicle No.", dataIndex: "vehicleNumber", key: "vehicleNumber" },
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
                  ]}
                />
              ),
            },
            {
              key: "drivers",
              label: `Drivers (${drivers.length})`,
              children: (
                <DataTable<DriverDto>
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
          ]}
        />
      </Card>
    </div>
  );
}

export default VehicleOwnerDetailsView;
