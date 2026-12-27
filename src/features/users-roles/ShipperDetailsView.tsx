"use client";

import React, { useEffect, useState } from "react";
import { EditOutlined } from "@ant-design/icons";
import { Button, Card, Descriptions, Tabs } from "antd";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import type { OrderDto, ShipperDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "./utils";

export function ShipperDetailsView({ shipperId }: { shipperId: string }) {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const canEdit = hasPermission(userProfile, "shipper:update");
  const [shipper, setShipper] = useState<ShipperDto | null>(null);
  const [orders, setOrders] = useState<OrderDto[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [shipperRes, ordersRes] = await Promise.all([
          bffProxy<ShipperDto>(`users/get-user/${shipperId}`),
          bffProxy<OrderDto[]>("order", { query: { page: 1, limit: 20 } }),
        ]);
        if (shipperRes.success && shipperRes.data) {
          setShipper(shipperRes.data);
        }
        if (ordersRes.success && ordersRes.data) {
          const all = unwrapList<OrderDto>(ordersRes.data, ["orders"]);
          setOrders(all.filter((o) => String(o.shipperId) === String(shipperId)));
        }
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [shipperId]);

  return (
    <div>
      <PageHeader
        title={shipper?.companyName ?? `Shipper #${shipperId}`}
        subtitle={shipper?.email}
        showBack
        backHref="/shipper"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Shippers", href: "/shipper" },
          { title: shipper?.companyName ?? `#${shipperId}` },
        ]}
        extra={
          canEdit && (
            <Button
              type="primary"
              icon={<EditOutlined />}
              onClick={() => router.push(`/shipper/edit/${shipperId}`)}
            >
              Edit Shipper
            </Button>
          )
        }
      />

      <Card loading={loading} style={{ borderRadius: 10 }}>
        <Tabs
          items={[
            {
              key: "info",
              label: "Company & Compliance",
              children: shipper && (
                <Descriptions bordered column={{ xs: 1, sm: 2 }}>
                  <Descriptions.Item label="Company Name">{shipper.companyName}</Descriptions.Item>
                  <Descriptions.Item label="Contact Person">
                    {shipper.contactPersonName}
                  </Descriptions.Item>
                  <Descriptions.Item label="Email">{shipper.email}</Descriptions.Item>
                  <Descriptions.Item label="Contact Number">
                    {shipper.contactNumber}
                  </Descriptions.Item>
                  <Descriptions.Item label="PAN Number">{shipper.panNumber ?? "—"}</Descriptions.Item>
                  <Descriptions.Item label="Address">{shipper.address ?? "—"}</Descriptions.Item>
                  <Descriptions.Item label="Status">
                    <StatusTag status={shipper.status} />
                  </Descriptions.Item>
                  <Descriptions.Item label="Trip Access">
                    <StatusTag status={shipper.tripAccess ? "ACTIVE" : "INACTIVE"} />
                  </Descriptions.Item>
                </Descriptions>
              ),
            },
            {
              key: "orders",
              label: `Orders (${orders.length})`,
              children: (
                <DataTable<OrderDto>
                  rowKey="orderId"
                  dataSource={orders}
                  columns={[
                    { title: "Order Code", dataIndex: "orderCode", key: "orderCode" },
                    {
                      title: "Pickup",
                      key: "pickup",
                      render: (_, r) => r.pickup?.locationName ?? "—",
                    },
                    {
                      title: "Delivery",
                      key: "delivery",
                      render: (_, r) => r.delivery?.locationName ?? "—",
                    },
                    {
                      title: "Weight",
                      key: "weight",
                      render: (_, r) => `${r.totalWeight} ${r.unitName}`,
                    },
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

export default ShipperDetailsView;
