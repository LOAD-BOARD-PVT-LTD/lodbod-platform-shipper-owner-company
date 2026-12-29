"use client";

import React from "react";
import { Button, Tag, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import Link from "next/link";
import type { OrderDto } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import DataTable from "@/features/shared/components/DataTable";
import StatusTag from "@/features/shared/components/StatusTag";

export function RecentOrdersTable({
  orders,
  title = "Recent Orders",
}: {
  orders: OrderDto[];
  title?: string;
}) {
  const columns: ColumnsType<OrderDto> = [
    {
      title: "Order Code",
      dataIndex: "orderCode",
      key: "orderCode",
      render: (val: string, r) => (
        <Link
          href={`/order/detail/${r.orderId}`}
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
      title: "Shipper",
      dataIndex: "shipperName",
      key: "shipperName",
    },
    {
      title: "Route",
      key: "route",
      render: (_, r) => (
        <div style={{ fontSize: 13 }}>
          <div>{r.pickup.resolvedLabel || r.pickup.locationName}</div>
          <div style={{ color: color.LIGHT_GRAY }}>
            → {r.delivery.resolvedLabel || r.delivery.locationName}
          </div>
        </div>
      ),
    },
    {
      title: "Materials & Weight",
      key: "weight",
      render: (_, r) => (
        <div>
          <div style={{ fontVariantNumeric: "tabular-nums" }}>
            <strong>{r.totalWeight}</strong> {r.unitName}
          </div>
          <div style={{ marginTop: 2 }}>
            {r.shipmentMaterials.slice(0, 2).map((m) => (
              <Tag key={m} style={{ fontSize: 11 }}>
                {m}
              </Tag>
            ))}
          </div>
        </div>
      ),
    },
    {
      title: "Est. Price",
      dataIndex: "estimatedPrice",
      key: "estimatedPrice",
      render: (val?: number) => (
        <span style={{ fontVariantNumeric: "tabular-nums", fontWeight: 500 }}>
          {typeof val === "number" ? `NPR ${val.toLocaleString()}` : "—"}
        </span>
      ),
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (s: string) => <StatusTag status={s} />,
    },
    {
      title: "Action",
      key: "action",
      width: 90,
      render: (_, r) => (
        <Link
          href={`/order/detail/${r.orderId}`}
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
        <Link href="/order">
          <Button type="link" style={{ paddingInline: 0, fontWeight: 600 }}>
            View All Orders
          </Button>
        </Link>
      </div>
      <DataTable<OrderDto>
        rowKey="orderId"
        columns={columns}
        dataSource={orders}
        scrollX={820}
      />
    </div>
  );
}

export default RecentOrdersTable;
