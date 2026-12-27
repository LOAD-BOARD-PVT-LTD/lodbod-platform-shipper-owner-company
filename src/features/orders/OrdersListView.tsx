"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  PlusOutlined,
  RedoOutlined } from "@ant-design/icons";
import { Button,
  Form,
  Input,
  InputNumber,
  Space,
  Tabs,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import type { OrderDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import { color } from "@/core/theme/tokens";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { SHIPMENT_MATERIALS, formatNpr } from "./constants";
import { appMessage as message } from "@/core/theme/feedback";

type OrderTab = "NEW" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED" | "DRAFT";

export function OrdersListView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const canCreate = hasPermission(userProfile, ["order:create", "bid_request:create"]);

  const [activeTab, setActiveTab] = useState<OrderTab>("NEW");
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<OrderDto[]>([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Filter drawer
  const [filterOpen, setFilterOpen] = useState(false);
  const [materialFilter, setMaterialFilter] = useState<string | undefined>(undefined);
  const [minWeight, setMinWeight] = useState<number | undefined>(undefined);
  const [locationFilter, setLocationFilter] = useState("");

  // Cancel modal
  const [cancelOrder, setCancelOrder] = useState<OrderDto | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const fetchOrders = useCallback(async () => {
    const res = await bffProxy<OrderDto[]>("order", { query: { page: 1, limit: 100 } });
    return res.success && Array.isArray(res.data) ? res.data : [];
  }, []);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      setOrders(await fetchOrders());
    } finally {
      setLoading(false);
    }
  }, [fetchOrders]);

  useEffect(() => {
    let active = true;
    fetchOrders()
      .then((data) => {
        if (active) setOrders(data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchOrders]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    const locQ = locationFilter.trim().toLowerCase();

    return orders.filter((o) => {
      const statusMatch =
        activeTab === "NEW"
          ? o.status === "NEW" || o.status === "BIDDING"
          : o.status === activeTab;
      if (!statusMatch) return false;
      if (materialFilter && !o.shipmentMaterials.includes(materialFilter)) return false;
      if (minWeight !== undefined && o.totalWeight < minWeight) return false;
      if (
        locQ &&
        !o.pickup.locationName.toLowerCase().includes(locQ) &&
        !o.delivery.locationName.toLowerCase().includes(locQ)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        o.orderCode.toLowerCase().includes(q) ||
        o.shipperName.toLowerCase().includes(q) ||
        o.pickup.locationName.toLowerCase().includes(q) ||
        o.delivery.locationName.toLowerCase().includes(q) ||
        o.shipmentMaterials.some((m) => m.toLowerCase().includes(q))
      );
    });
  }, [orders, activeTab, materialFilter, minWeight, locationFilter, search]);

  const handleCancelConfirm = async () => {
    if (!cancelOrder) return;
    setCancelling(true);
    try {
      const res = await bffProxy(`order/${cancelOrder.orderId}`, {
        method: "PUT",
        body: { status: "CANCELLED" },
      });
      if (res.success) {
        message.success(`Order ${cancelOrder.orderCode} cancelled.`);
        await loadOrders();
      } else {
        message.error(res.error?.message ?? "Failed to cancel order.");
      }
    } finally {
      setCancelling(false);
      setCancelOrder(null);
    }
  };

  const columns: ColumnsType<OrderDto> = [
    {
      title: "Order Code",
      dataIndex: "orderCode",
      render: (code: string, r) => (
        <div>
          <Typography.Text strong>{code}</Typography.Text>
          <div style={{ fontSize: 12, color: color.TEXT }}>{r.shipperName}</div>
        </div>
      ),
    },
    {
      title: "Materials",
      dataIndex: "shipmentMaterials",
      render: (mats: string[]) => (
        <Space wrap size={4}>
          {mats.map((m) => (
            <Tag key={m}>{m}</Tag>
          ))}
        </Space>
      ),
    },
    {
      title: "Pickup → Delivery",
      key: "route",
      render: (_, r) => (
        <div>
          <div>{r.pickup.locationName}</div>
          <div style={{ fontSize: 12, color: color.TEXT }}>→ {r.delivery.locationName}</div>
        </div>
      ),
    },
    {
      title: "Weight",
      key: "weight",
      render: (_, r) => `${r.totalWeight} ${r.unitName}`,
    },
    {
      title: "Estimated Price",
      dataIndex: "estimatedPrice",
      render: (p?: number) => <Typography.Text strong>{formatNpr(p)}</Typography.Text>,
    },
    {
      title: "Status",
      dataIndex: "status",
      render: (s: string) => <StatusTag status={s} />,
    },
    {
      title: "Actions",
      key: "actions",
      fixed: "right",
      render: (_, r) => (
        <Space size="small" wrap>
          <Button
            size="small"
            type="link"
            onClick={() =>
              router.push(`/order/details/${r.status.toLowerCase()}/${r.orderId}`)
            }
          >
            View
          </Button>
          {r.status === "DRAFT" ? (
            <Button
              size="small"
              type="link"
              onClick={() => router.push(`/orders/create?orderId=${r.orderId}&action=draft`)}
            >
              Resume
            </Button>
          ) : (
            <Button
              size="small"
              type="link"
              icon={<RedoOutlined />}
              onClick={() => router.push(`/orders/create?orderId=${r.orderId}&action=repeat`)}
            >
              Repeat
            </Button>
          )}
          {(r.status === "NEW" || r.status === "BIDDING" || r.status === "DRAFT") && (
            <Button
              size="small"
              type="link"
              danger
              onClick={() => setCancelOrder(r)}
            >
              Cancel
            </Button>
          )}
        </Space>
      ),
    },
  ];

  const tabItems: Array<{ key: OrderTab; label: string }> = [
    { key: "NEW", label: "New" },
    { key: "IN_PROGRESS", label: "In Progress" },
    { key: "COMPLETED", label: "Completed" },
    { key: "CANCELLED", label: "Cancelled" },
    { key: "DRAFT", label: "Draft" },
  ];

  return (
    <div>
      <PageHeader
        title="Orders"
        subtitle="Track your shipment orders across New, In Progress, Completed, Cancelled, and Draft states."
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Orders" }]}
        extra={
          canCreate && (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => router.push("/orders/create")}
            >
              Create Order
            </Button>
          )
        }
      />

      <Tabs
        activeKey={activeTab}
        onChange={(k) => {
          setActiveTab(k as OrderTab);
          setPage(1);
        }}
        items={tabItems.map((tab) => ({
          key: tab.key,
          label: tab.label,
          children: (
            <DataTable<OrderDto>
              rowKey="orderId"
              columns={columns}
              dataSource={filteredOrders}
              loading={loading}
              page={page}
              pageSize={pageSize}
              onPageChange={(p, s) => {
                setPage(p);
                setPageSize(s);
              }}
              searchValue={search}
              onSearchChange={(v) => {
                setSearch(v);
                setPage(1);
              }}
              searchPlaceholder="Search order code, shipper, location..."
              onOpenFilter={() => setFilterOpen(true)}
              onRefresh={loadOrders}
            />
          ),
        }))}
      />

      <FilterDrawer
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        onApply={() => {
          setPage(1);
          setFilterOpen(false);
        }}
        onReset={() => {
          setMaterialFilter(undefined);
          setMinWeight(undefined);
          setLocationFilter("");
          setPage(1);
          setFilterOpen(false);
        }}
      >
        <Form layout="vertical">
          <Form.Item label="Material">
            <Input.Group compact>
              <Button
                style={{ width: "100%", textAlign: "left", display: "none" }}
              />
            </Input.Group>
            <Input
              placeholder="Filter by pickup or delivery location"
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
            />
          </Form.Item>
          <Form.Item label="Shipment Material">
            <Input.Group>
              <select
                value={materialFilter ?? ""}
                onChange={(e) => setMaterialFilter(e.target.value || undefined)}
                style={{
                  width: "100%",
                  height: 32,
                  borderRadius: 6,
                  border: `1px solid ${color.BORDER_GREY}`,
                  padding: "0 8px",
                }}
              >
                <option value="">All materials</option>
                {SHIPMENT_MATERIALS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </Input.Group>
          </Form.Item>
          <Form.Item label="Minimum Weight (Ton)">
            <InputNumber
              style={{ width: "100%" }}
              min={0}
              value={minWeight}
              onChange={(v) => setMinWeight(v === null ? undefined : Number(v))}
            />
          </Form.Item>
        </Form>
      </FilterDrawer>

      <ConfirmModal
        open={Boolean(cancelOrder)}
        title={`Cancel ${cancelOrder?.orderCode ?? "order"}?`}
        description="Are you sure you want to cancel this order? This updates the order status to Cancelled."
        confirmText="Cancel Order"
        danger
        loading={cancelling}
        onConfirm={handleCancelConfirm}
        onCancel={() => setCancelOrder(null)}
      />
    </div>
  );
}

export default OrdersListView;
