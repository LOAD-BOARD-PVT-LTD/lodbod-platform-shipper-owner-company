"use client";

import React, { useEffect, useState } from "react";
import { EditOutlined } from "@ant-design/icons";
import { Button, Card, Descriptions, Table, Tabs } from "antd";
import type { DescriptionsProps } from "antd";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import type { OrderDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import AccessRestrictedCard from "./AccessRestrictedCard";
import { normalizeShipper, type NormalizedShipper } from "./normalizers";
import { unwrapList } from "./utils";

export function ShipperDetailsView({ shipperId }: { shipperId: string }) {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const canDetail = hasPermission(userProfile, ["shipper:detail", "shipper:list_all"]);
  const canEdit = hasPermission(userProfile, "shipper:update");

  const [shipper, setShipper] = useState<NormalizedShipper | null>(null);
  const [orders, setOrders] = useState<OrderDto[]>([]);
  const [loading, setLoading] = useState(canDetail);

  useEffect(() => {
    if (!canDetail) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [shipperRes, ordersRes] = await Promise.all([
          bffProxy<unknown>(`users/get-user/${shipperId}`),
          bffProxy<unknown>("order", { query: { page: 1, limit: 20 } }),
        ]);
        if (!active) return;
        if (shipperRes.success && shipperRes.data) {
          setShipper(normalizeShipper(shipperRes.data));
        }
        if (ordersRes.success && ordersRes.data) {
          const all = unwrapList<OrderDto>(ordersRes.data, ["orders", "data", "items"]);
          setOrders(all.filter((o) => String(o.shipperId) === String(shipperId)));
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [canDetail, shipperId]);

  if (!canDetail) {
    return (
      <AccessRestrictedCard subtitle="You do not have permission (shipper:detail) to view shipper details." />
    );
  }

  return (
    <div>
      <PageHeader
        title="Shipper Details"
        subtitle={shipper?.companyName || shipper?.email || `#${shipperId}`}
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

      <Card loading={loading} style={{ borderRadius: 12 }}>
        <Tabs
          items={[
            {
              key: "info",
              label: "Details",
              children: shipper && (() => {
                const items: DescriptionsProps["items"] = [
                  {
                    key: "businessType",
                    label: "Business Type",
                    children: shipper.shipperCategory || "—",
                  },
                  {
                    key: "companyName",
                    label: "Company / Full Name",
                    children: shipper.companyName || shipper.contactPersonName,
                  },
                  {
                    key: "contactPerson",
                    label: "Contact Person",
                    children: shipper.contactPersonName,
                  },
                  { key: "email", label: "Email", children: shipper.email || "—" },
                  {
                    key: "contactNumber",
                    label: "Contact Number",
                    children: shipper.contactNumber || "—",
                  },
                  {
                    key: "companyContactNumber",
                    label: "Company Contact Number",
                    children: shipper.companyContactNumber || "—",
                  },
                  {
                    key: "state",
                    label: "State",
                    children: shipper.userAddress?.state || "—",
                  },
                  {
                    key: "district",
                    label: "District",
                    children: shipper.userAddress?.district || "—",
                  },
                  {
                    key: "localLevel",
                    label: "Local Level",
                    children: shipper.userAddress?.localLevel || "—",
                  },
                  {
                    key: "streetAddress",
                    label: "Street Address",
                    children: shipper.userAddress?.streetAddress || shipper.address || "—",
                  },
                  {
                    key: "pan",
                    label: "PAN / VAT Number",
                    children: shipper.panNumber || "—",
                  },
                  {
                    key: "regNo",
                    label: "Registration Number",
                    children: shipper.registrationNumber || "—",
                  },
                  {
                    key: "status",
                    label: "Status",
                    children: <StatusTag status={shipper.status} />,
                  },
                  {
                    key: "tripAccess",
                    label: "Trip and Tracking Access",
                    children: (
                      <StatusTag status={shipper.tripAccess ? "ACTIVE" : "INACTIVE"} />
                    ),
                  },
                  {
                    key: "normalBid",
                    label: "Normal Bid",
                    children: (
                      <StatusTag status={shipper.normalBid ? "ACTIVE" : "INACTIVE"} />
                    ),
                  },
                  {
                    key: "platformDepth",
                    label: "Platform Depth",
                    children: (
                      <StatusTag status={shipper.platformDepth ? "ACTIVE" : "INACTIVE"} />
                    ),
                  },
                  {
                    key: "contractShipper",
                    label: "Contract Shipper",
                    children: (
                      <StatusTag status={shipper.contractShipper ? "ACTIVE" : "INACTIVE"} />
                    ),
                  },
                ];

                return (
                  <>
                    <Descriptions bordered column={{ xs: 1, sm: 2 }} items={items} />
                    {shipper.shipperCategory === "COMPANY" &&
                      shipper.contactPerson &&
                      shipper.contactPerson.length > 0 && (
                        <div style={{ marginTop: 20 }}>
                          <Table
                            rowKey={(r) => r.key || r.contactNumber}
                            pagination={false}
                            bordered
                            dataSource={shipper.contactPerson}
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
