"use client";

import React from "react";
import { Button, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import Link from "next/link";
import type { TripDto } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import DataTable from "@/features/shared/components/DataTable";
import StatusTag from "@/features/shared/components/StatusTag";

export function OngoingTripsTable({
  trips,
  title = "Ongoing Trips",
}: {
  trips: TripDto[];
  title?: string;
}) {
  const columns: ColumnsType<TripDto> = [
    {
      title: "Trip Code",
      dataIndex: "tripCode",
      key: "tripCode",
      render: (val: string, record) => (
        <Link
          href={`/trip/details/${record.tripId}`}
          style={{
            fontWeight: 600,
            color: color.PRIMARY,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {val}
        </Link>
      ),
    },
    {
      title: "Vehicle & Driver",
      key: "vehicle",
      render: (_, r) => (
        <div>
          <div style={{ fontWeight: 600, color: color.TEXT_COLOR }}>{r.vehicleNumber}</div>
          <div style={{ fontSize: 12, color: color.TEXT }}>
            {r.driverName}
            {r.driverContact ? ` • ${r.driverContact}` : ""}
          </div>
        </div>
      ),
    },
    {
      title: "Pickup",
      key: "pickup",
      render: (_, r) => (
        <Typography.Text style={{ fontSize: 13 }}>
          {r.pickupLabel || r.pickupLocation}
        </Typography.Text>
      ),
    },
    {
      title: "Delivery",
      key: "delivery",
      render: (_, r) => (
        <Typography.Text style={{ fontSize: 13 }}>
          {r.deliveryLabel || r.deliveryLocation}
        </Typography.Text>
      ),
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (status: string) => <StatusTag status={status} />,
    },
    {
      title: "Action",
      key: "action",
      width: 90,
      render: (_, record) => (
        <Link
          href={`/trip/details/${record.tripId}`}
          style={{ fontWeight: 600, color: color.PRIMARY, fontSize: 13 }}
        >
          View
        </Link>
      ),
    },
  ];

  return (
    <div style={{ marginTop: 20 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 10,
        }}
      >
        <Typography.Title level={5} style={{ margin: 0, color: color.TEXT_COLOR }}>
          {title}
        </Typography.Title>
        <Link href="/trip">
          <Button type="link" style={{ paddingInline: 0, fontWeight: 600 }}>
            View All Trips
          </Button>
        </Link>
      </div>
      <DataTable<TripDto>
        rowKey="tripId"
        columns={columns}
        dataSource={trips}
        scrollX={760}
      />
    </div>
  );
}

export default OngoingTripsTable;
