"use client";

import React, { useEffect, useState } from "react";
import { EditOutlined } from "@ant-design/icons";
import { Button, Card, Descriptions, Tabs, Tag } from "antd";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import type { DriverDto, TripDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatDateOnly, unwrapList } from "./utils";

export function DriverDetailsView({ driverId }: { driverId: string }) {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const canEdit = hasPermission(userProfile, "driver:update");
  const [driver, setDriver] = useState<DriverDto | null>(null);
  const [trips, setTrips] = useState<TripDto[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [driverRes, tripsRes] = await Promise.all([
          bffProxy<DriverDto>(`users/driver/${driverId}`),
          bffProxy<TripDto[]>("trip", { query: { page: 1, limit: 20 } }),
        ]);
        if (driverRes.success && driverRes.data) {
          setDriver(driverRes.data);
        }
        if (tripsRes.success && tripsRes.data) {
          const allTrips = unwrapList<TripDto>(tripsRes.data, ["trips"]);
          setTrips(allTrips.filter((t) => String(t.driverId) === String(driverId)));
        }
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [driverId]);

  const title = driver?.fullName || (driver ? `${driver.firstName} ${driver.lastName}` : `Driver #${driverId}`);

  return (
    <div>
      <PageHeader
        title={title}
        subtitle={`License: ${driver?.licenseNumber ?? "—"}`}
        showBack
        backHref="/driver"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Drivers", href: "/driver" },
          { title: title },
        ]}
        extra={
          canEdit && (
            <Button
              type="primary"
              icon={<EditOutlined />}
              onClick={() => router.push(`/driver/edit/${driverId}`)}
            >
              Edit Driver
            </Button>
          )
        }
      />

      <Card loading={loading} style={{ borderRadius: 10 }}>
        <Tabs
          items={[
            {
              key: "profile",
              label: "Driver Profile",
              children: driver && (
                <Descriptions bordered column={{ xs: 1, sm: 2 }}>
                  <Descriptions.Item label="Full Name">{title}</Descriptions.Item>
                  <Descriptions.Item label="Contact Number">{driver.contactNumber}</Descriptions.Item>
                  <Descriptions.Item label="Email">{driver.email ?? "—"}</Descriptions.Item>
                  <Descriptions.Item label="License Number">{driver.licenseNumber}</Descriptions.Item>
                  <Descriptions.Item label="License Expiry">
                    {formatDateOnly(driver.licenseExpiry)}
                  </Descriptions.Item>
                  <Descriptions.Item label="Citizenship No.">
                    {driver.citizenshipNumber ?? "—"}
                  </Descriptions.Item>
                  <Descriptions.Item label="Vehicle Owner">
                    {driver.vehicleOwnerName ?? "—"}
                  </Descriptions.Item>
                  <Descriptions.Item label="Assigned Vehicle">
                    {driver.assignedVehicleNumber ? (
                      <Tag color="blue">{driver.assignedVehicleNumber}</Tag>
                    ) : (
                      "Unassigned"
                    )}
                  </Descriptions.Item>
                  <Descriptions.Item label="Account Status">
                    <StatusTag status={driver.status} />
                  </Descriptions.Item>
                  <Descriptions.Item label="TQMS Verification">
                    <StatusTag status={driver.tqmsStatus ?? "PENDING"} />
                  </Descriptions.Item>
                </Descriptions>
              ),
            },
            {
              key: "trips",
              label: `Assigned Trips (${trips.length})`,
              children: (
                <DataTable<TripDto>
                  rowKey="tripId"
                  dataSource={trips}
                  columns={[
                    { title: "Trip Code", dataIndex: "tripCode", key: "tripCode" },
                    { title: "Vehicle", dataIndex: "vehicleNumber", key: "vehicleNumber" },
                    { title: "Pickup", dataIndex: "pickupLocation", key: "pickupLocation" },
                    { title: "Delivery", dataIndex: "deliveryLocation", key: "deliveryLocation" },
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

export default DriverDetailsView;
