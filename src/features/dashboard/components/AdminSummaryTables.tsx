"use client";

import React from "react";
import { Space, Tag, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import Link from "next/link";
import { hasPermission } from "@/core/auth/rbac";
import type { UserProfile } from "@/core/contracts/auth";
import type {
  DashboardDriverSummaryItem,
  DashboardShipperSummaryItem,
  DashboardSummaryDto,
  DashboardTripSummaryItem,
  DashboardVehicleOwnerSummaryItem,
} from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import DataTable from "@/features/shared/components/DataTable";
import StatusTag from "@/features/shared/components/StatusTag";

export function AdminSummaryTables({
  userProfile,
  summary,
}: {
  userProfile: UserProfile;
  summary: DashboardSummaryDto;
}) {
  const canViewOwners = hasPermission(userProfile, [
    "vehicle_owner:list_all",
    "vehicle_owner:detail",
  ]);
  const canViewTrips = hasPermission(userProfile, ["trip:list_all", "trip:detail"]);
  const canViewShippers = hasPermission(userProfile, [
    "shipper:list_all",
    "shipper:detail",
  ]);
  const canViewDrivers = hasPermission(userProfile, ["driver:list_all", "driver:detail"]);

  const vehicleOwnerColumns: ColumnsType<DashboardVehicleOwnerSummaryItem> = [
    {
      title: "Name",
      dataIndex: "name",
      key: "name",
      render: (val: string) => (
        <Typography.Text strong style={{ color: color.TEXT_COLOR }}>
          {val || "—"}
        </Typography.Text>
      ),
    },
    {
      title: "Contact No.",
      dataIndex: "contactNumber",
      key: "contactNumber",
      render: (val: string) => (
        <span style={{ fontVariantNumeric: "tabular-nums" }}>{val || "—"}</span>
      ),
    },
    {
      title: "Owner Type",
      dataIndex: "ownerType",
      key: "ownerType",
      render: (val: string) => <Tag>{val || "INDIVIDUAL"}</Tag>,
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
      width: 90,
      render: (_, record) => (
        <Link
          href={record.id ? `/vehicle-owner/details/${record.id}` : "/vehicle-owner"}
          style={{ color: color.PRIMARY, fontWeight: 600, fontSize: 13 }}
        >
          View
        </Link>
      ),
    },
  ];

  const tripColumns: ColumnsType<DashboardTripSummaryItem> = [
    {
      title: "Trip No.",
      dataIndex: "tripNumber",
      key: "tripNumber",
      render: (val: string, record) => (
        <Link
          href={record.id ? `/trip/details/${record.id}` : "/trip"}
          style={{
            color: color.PRIMARY,
            fontWeight: 600,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {val}
        </Link>
      ),
    },
    {
      title: "Vehicle No.",
      dataIndex: "vehicleNumber",
      key: "vehicleNumber",
      render: (val: string) => (
        <Typography.Text strong style={{ color: color.TEXT_COLOR }}>
          {val || "—"}
        </Typography.Text>
      ),
    },
    {
      title: "From",
      dataIndex: "from",
      key: "from",
      render: (val: string) => (
        <Typography.Text style={{ fontSize: 13 }}>{val || "—"}</Typography.Text>
      ),
    },
    {
      title: "To",
      dataIndex: "to",
      key: "to",
      render: (val: string) => (
        <Typography.Text style={{ fontSize: 13 }}>{val || "—"}</Typography.Text>
      ),
    },
    {
      title: "Trip Status",
      dataIndex: "tripStatus",
      key: "tripStatus",
      render: (val: string) => <StatusTag status={val} />,
    },
    {
      title: "Action",
      key: "action",
      width: 90,
      render: (_, record) => (
        <Link
          href={record.id ? `/trip/details/${record.id}` : "/trip"}
          style={{ color: color.PRIMARY, fontWeight: 600, fontSize: 13 }}
        >
          View
        </Link>
      ),
    },
  ];

  const shipperColumns: ColumnsType<DashboardShipperSummaryItem> = [
    {
      title: "Name",
      dataIndex: "name",
      key: "name",
      render: (val: string) => (
        <Typography.Text strong style={{ color: color.TEXT_COLOR }}>
          {val || "—"}
        </Typography.Text>
      ),
    },
    {
      title: "Contact No.",
      dataIndex: "contactNumber",
      key: "contactNumber",
      render: (val: string) => (
        <span style={{ fontVariantNumeric: "tabular-nums" }}>{val || "—"}</span>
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
      width: 90,
      render: (_, record) => (
        <Link
          href={record.id ? `/shipper/details/${record.id}` : "/shipper"}
          style={{ color: color.PRIMARY, fontWeight: 600, fontSize: 13 }}
        >
          View
        </Link>
      ),
    },
  ];

  const driverColumns: ColumnsType<DashboardDriverSummaryItem> = [
    {
      title: "Name",
      dataIndex: "name",
      key: "name",
      render: (val: string) => (
        <Typography.Text strong style={{ color: color.TEXT_COLOR }}>
          {val || "—"}
        </Typography.Text>
      ),
    },
    {
      title: "Contact No.",
      dataIndex: "contactNumber",
      key: "contactNumber",
      render: (val: string) => (
        <span style={{ fontVariantNumeric: "tabular-nums" }}>{val || "—"}</span>
      ),
    },
    {
      title: "Assigned Vehicle",
      dataIndex: "assignedVehicle",
      key: "assignedVehicle",
      render: (val: string) => val || "Unassigned",
    },
    {
      title: "Vehicle Owner",
      dataIndex: "vehicleOwner",
      key: "vehicleOwner",
      render: (val: string) => val || "—",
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
      width: 90,
      render: (_, record) => (
        <Link
          href={record.id ? `/driver/details/${record.id}` : "/driver"}
          style={{ color: color.PRIMARY, fontWeight: 600, fontSize: 13 }}
        >
          View
        </Link>
      ),
    },
  ];

  const vehicleOwnerRows = summary.vehicleOwnerSummary ?? [];
  const tripRows = summary.tripSummary ?? [];
  const shipperRows = summary.shipperSummary ?? [];
  const driverRows = summary.driverSummary ?? [];

  if (!canViewOwners && !canViewTrips && !canViewShippers && !canViewDrivers) {
    return null;
  }

  return (
    <Space direction="vertical" size={20} style={{ width: "100%", marginTop: 20 }}>
      {canViewOwners && (
        <div>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 10,
            }}
          >
            <Typography.Title level={5} style={{ margin: 0, color: color.TEXT_COLOR }}>
              Vehicle Owner Details
            </Typography.Title>
            <Link href="/vehicle-owner" style={{ color: color.PRIMARY, fontWeight: 600, fontSize: 13 }}>
              View All Vehicle Owners
            </Link>
          </div>
          <DataTable<DashboardVehicleOwnerSummaryItem>
            rowKey={(r) => `vo-${r.id}-${r.contactNumber}`}
            columns={vehicleOwnerColumns}
            dataSource={vehicleOwnerRows}
            scrollX={700}
          />
        </div>
      )}

      {canViewTrips && (
        <div>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 10,
            }}
          >
            <Typography.Title level={5} style={{ margin: 0, color: color.TEXT_COLOR }}>
              Trip Details
            </Typography.Title>
            <Link href="/trip" style={{ color: color.PRIMARY, fontWeight: 600, fontSize: 13 }}>
              View All Trips
            </Link>
          </div>
          <DataTable<DashboardTripSummaryItem>
            rowKey={(r) => `trp-${r.id}-${r.tripNumber}`}
            columns={tripColumns}
            dataSource={tripRows}
            scrollX={760}
          />
        </div>
      )}

      {canViewShippers && (
        <div>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 10,
            }}
          >
            <Typography.Title level={5} style={{ margin: 0, color: color.TEXT_COLOR }}>
              Shippers Details
            </Typography.Title>
            <Link href="/shipper" style={{ color: color.PRIMARY, fontWeight: 600, fontSize: 13 }}>
              View All Shippers
            </Link>
          </div>
          <DataTable<DashboardShipperSummaryItem>
            rowKey={(r) => `shp-${r.id}-${r.contactNumber}`}
            columns={shipperColumns}
            dataSource={shipperRows}
            scrollX={640}
          />
        </div>
      )}

      {canViewDrivers && (
        <div>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 10,
            }}
          >
            <Typography.Title level={5} style={{ margin: 0, color: color.TEXT_COLOR }}>
              Driver Details
            </Typography.Title>
            <Link href="/driver" style={{ color: color.PRIMARY, fontWeight: 600, fontSize: 13 }}>
              View All Drivers
            </Link>
          </div>
          <DataTable<DashboardDriverSummaryItem>
            rowKey={(r) => `drv-${r.id}-${r.contactNumber}`}
            columns={driverColumns}
            dataSource={driverRows}
            scrollX={780}
          />
        </div>
      )}
    </Space>
  );
}

export default AdminSummaryTables;
