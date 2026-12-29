"use client";

import React, { useEffect, useState } from "react";
import { EditOutlined } from "@ant-design/icons";
import { Button, Card, Descriptions, Tabs, Tag } from "antd";
import type { DescriptionsProps } from "antd";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import type { TripDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import DataTable from "@/features/shared/components/DataTable";
import { convertAdToBs } from "@/features/shared/components/NepaliDateInput";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import AccessRestrictedCard from "./AccessRestrictedCard";
import { normalizeDriver, type NormalizedDriver } from "./normalizers";
import { formatDateOnly, formatDateTime, unwrapList } from "./utils";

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
  remarks?: string;
}

export function DriverDetailsView({ driverId }: { driverId: string }) {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const canDetail = hasPermission(userProfile, [
    "driver:detail",
    "driver:list_all",
    "driver:list",
  ]);
  const canEdit = hasPermission(userProfile, "driver:update");

  const [driver, setDriver] = useState<NormalizedDriver | null>(null);
  const [trips, setTrips] = useState<TripDto[]>([]);
  const [points, setPoints] = useState<PointLogRow[]>([]);
  const [loading, setLoading] = useState(canDetail);

  useEffect(() => {
    if (!canDetail) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [driverRes, tripsRes] = await Promise.all([
          bffProxy<unknown>(`users/driver/${driverId}`),
          bffProxy<unknown>("trip/v2", { query: { page: 1, limit: 20 } }),
        ]);
        if (!active) return;

        if (driverRes.success && driverRes.data) {
          const normalized = normalizeDriver(driverRes.data);
          setDriver(normalized);

          const targetUserId = normalized.userId || normalized.driverId;
          const ptRes = await bffProxy<unknown>(`payment/point/${targetUserId}`, {
            query: { page: 1, limit: 20 },
          });
          if (active && ptRes.success && ptRes.data) {
            setPoints(unwrapList<PointLogRow>(ptRes.data, ["points", "data", "items"]));
          }
        }
        if (tripsRes.success && tripsRes.data) {
          const allTrips = unwrapList<TripDto>(tripsRes.data, ["trips", "data", "items"]);
          setTrips(allTrips.filter((t) => String(t.driverId) === String(driverId)));
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [canDetail, driverId]);

  if (!canDetail) {
    return (
      <AccessRestrictedCard subtitle="You do not have permission (driver:detail) to view driver details." />
    );
  }

  const title =
    driver?.fullName ||
    (driver ? `${driver.firstName} ${driver.lastName}` : `Driver #${driverId}`);

  const bsExpiry = driver?.licenseExpiry ? convertAdToBs(driver.licenseExpiry) : "";

  return (
    <div>
      <PageHeader
        title="Driver Details"
        subtitle={`License: ${driver?.licenseNumber ?? "—"}`}
        showBack
        backHref="/driver"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Drivers", href: "/driver" },
          { title },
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

      <Card loading={loading} style={{ borderRadius: 12 }}>
        <Tabs
          items={[
            {
              key: "profile",
              label: "Driver Profile",
              children: driver && (() => {
                const items: DescriptionsProps["items"] = [
                  { key: "firstName", label: "First Name", children: driver.firstName || "—" },
                  {
                    key: "middleName",
                    label: "Middle Name",
                    children: driver.middleName || "—",
                  },
                  { key: "lastName", label: "Last Name", children: driver.lastName || "—" },
                  {
                    key: "contactNumber",
                    label: "Contact Number",
                    children: driver.contactNumber || "—",
                  },
                  {
                    key: "vehicleOwner",
                    label: "Vehicle Owner",
                    children: driver.vehicleOwnerName || "—",
                  },
                  {
                    key: "assignedVehicle",
                    label: "Assigned Vehicle",
                    children: driver.assignedVehicleNumber ? (
                      <Tag color="blue">{driver.assignedVehicleNumber}</Tag>
                    ) : (
                      "Unassigned"
                    ),
                  },
                  {
                    key: "state",
                    label: "State",
                    children: driver.userAddress?.state || "—",
                  },
                  {
                    key: "district",
                    label: "District",
                    children: driver.userAddress?.district || "—",
                  },
                  {
                    key: "localLevel",
                    label: "Local Level",
                    children: driver.userAddress?.localLevel || "—",
                  },
                  {
                    key: "streetAddress",
                    label: "Street Address",
                    children: driver.userAddress?.streetAddress || "—",
                  },
                  {
                    key: "licenseNumber",
                    label: "License Number",
                    children: driver.licenseNumber || "—",
                  },
                  {
                    key: "licenseExpiry",
                    label: "License Expiry Date",
                    children: driver.licenseExpiry
                      ? `${formatDateOnly(driver.licenseExpiry)}${
                          bsExpiry ? ` (${bsExpiry})` : ""
                        }`
                      : "—",
                  },
                  {
                    key: "citizenship",
                    label: "Citizenship Number",
                    children: driver.citizenshipNumber || "—",
                  },
                  {
                    key: "points",
                    label: "Points",
                    children: <Tag color="gold">{driver.pointsBalance} pts</Tag>,
                  },
                  {
                    key: "status",
                    label: "Account Status",
                    children: <StatusTag status={driver.status} />,
                  },
                  {
                    key: "tqms",
                    label: "TQMS Verification",
                    children: <StatusTag status={driver.tqmsStatus ?? "PENDING"} />,
                  },
                ];
                return <Descriptions bordered column={{ xs: 1, sm: 2 }} items={items} />;
              })(),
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

export default DriverDetailsView;
