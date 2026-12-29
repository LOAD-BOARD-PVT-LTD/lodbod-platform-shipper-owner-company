"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { PlusOutlined, RedoOutlined, UserOutlined } from "@ant-design/icons";
import { Alert, Button, Form, Input, InputNumber, Select, Space, Tabs, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import { useAppStore } from "@/core/store/useAppStore";
import { color } from "@/core/theme/tokens";
import { appMessage as message } from "@/core/theme/feedback";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { SHIPMENT_MATERIALS, formatNpr } from "./constants";
import {
  extractListTotal,
  normalizeRequestOrderList,
  type NormalizedRequestOrderRow,
} from "./orderUtils";

type OrderTab = "NEW" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";

const TAB_STATUS_QUERY: Record<OrderTab, string> = {
  NEW: "payment_accepted",
  IN_PROGRESS: "order_in_progress,pending",
  COMPLETED: "completed",
  CANCELLED: "canceled_by_shipper",
};

export function OrdersListView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const canCreate = hasPermission(userProfile, ["order:create", "bid_request:create"]);

  const [activeTab, setActiveTab] = useState<OrderTab>("NEW");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [orders, setOrders] = useState<NormalizedRequestOrderRow[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Filter drawer
  const [filterOpen, setFilterOpen] = useState(false);
  const [materialFilter, setMaterialFilter] = useState<string | undefined>(undefined);
  const [minWeight, setMinWeight] = useState<number | undefined>(undefined);
  const [locationFilter, setLocationFilter] = useState("");

  // Cancel modal
  const [cancelOrder, setCancelOrder] = useState<NormalizedRequestOrderRow | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const fetchOrders = useCallback(async () => {
    try {
      const res = await bffProxy<unknown>("order/requestandorder", {
        query: {
          status: TAB_STATUS_QUERY[activeTab],
          page,
          limit: pageSize,
        },
      });
      if (!res.success) {
        return {
          rows: [] as NormalizedRequestOrderRow[],
          total: 0,
          errorMsg: res.error?.message ?? "Failed to load orders.",
        };
      }
      if (!res.data) {
        return { rows: [] as NormalizedRequestOrderRow[], total: 0, errorMsg: null };
      }
      const rows = normalizeRequestOrderList(res.data);
      return {
        rows,
        total: res.meta?.total ?? extractListTotal(res.data, rows.length),
        errorMsg: null,
      };
    } catch (err) {
      return {
        rows: [] as NormalizedRequestOrderRow[],
        total: 0,
        errorMsg: err instanceof Error ? err.message : "Failed to load orders.",
      };
    }
  }, [activeTab, page, pageSize]);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchOrders();
      setErrorMsg(result.errorMsg);
      if (result.errorMsg) message.error(result.errorMsg);
      setOrders(result.rows);
      setTotal(result.total);
    } finally {
      setLoading(false);
    }
  }, [fetchOrders]);

  useEffect(() => {
    let active = true;
    fetchOrders()
      .then((result) => {
        if (!active) return;
        setErrorMsg(result.errorMsg);
        if (result.errorMsg) message.error(result.errorMsg);
        setOrders(result.rows);
        setTotal(result.total);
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
      if (materialFilter && !o.shipmentMaterials.includes(materialFilter)) return false;
      if (minWeight !== undefined && o.weightValue < minWeight) return false;
      if (
        locQ &&
        !o.pickup.toLowerCase().includes(locQ) &&
        !o.drop.toLowerCase().includes(locQ)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        o.needNumber.toLowerCase().includes(q) ||
        o.orderNumber.toLowerCase().includes(q) ||
        o.createdBy.toLowerCase().includes(q) ||
        o.pickup.toLowerCase().includes(q) ||
        o.drop.toLowerCase().includes(q) ||
        o.shipmentMaterials.some((m) => m.toLowerCase().includes(q))
      );
    });
  }, [orders, materialFilter, minWeight, locationFilter, search]);

  const handleCancelConfirm = async () => {
    if (!cancelOrder) return;
    setCancelling(true);
    try {
      const res = await bffProxy(`order/cancel/${cancelOrder.orderId}`, {
        method: "PUT",
        body: { status: "CANCELLED" },
      });
      if (res.success) {
        message.success(`Order ${cancelOrder.orderNumber} cancelled.`);
        await loadOrders();
      } else {
        message.error(res.error?.message ?? "Failed to cancel order.");
      }
    } finally {
      setCancelling(false);
      setCancelOrder(null);
    }
  };

  // Exact 10 live columns matching Order/index.tsx
  const columns: ColumnsType<NormalizedRequestOrderRow> = [
    {
      title: "Need Number",
      dataIndex: "needNumber",
      key: "needNumber",
      render: (val: string) => <Typography.Text strong>{val}</Typography.Text>,
    },
    {
      title: "Order Number",
      dataIndex: "orderNumber",
      key: "orderNumber",
    },
    {
      title: "Pickup",
      dataIndex: "pickup",
      key: "pickup",
    },
    {
      title: "Drop",
      dataIndex: "drop",
      key: "drop",
    },
    {
      title: "Created By",
      dataIndex: "createdBy",
      key: "createdBy",
    },
    {
      title: "Weight",
      dataIndex: "weightLabel",
      key: "weight",
    },
    {
      title: "Best Bid Price",
      dataIndex: "bestBidPrice",
      key: "bestBidPrice",
      render: (p: number | null) =>
        p !== null ? <Typography.Text strong>{formatNpr(p)}</Typography.Text> : "N/A",
    },
    {
      title: "Total Bids",
      dataIndex: "noOfBids",
      key: "numberOfBids",
      render: (cnt: number) => (
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            borderRadius: 15,
            padding: "4px 10px",
            backgroundColor: "#F8F8F8",
            fontSize: 12,
            whiteSpace: "nowrap",
          }}
        >
          {cnt === 0 ? (
            <span>Waiting</span>
          ) : (
            <>
              <UserOutlined style={{ color: color.PRIMARY }} />
              <span>{cnt} Bids</span>
            </>
          )}
        </div>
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
      fixed: "right",
      render: (_, r) => {
        const lowerStatus = r.status.toLowerCase();
        const detailId = r.orderId || r.vehicleSpecificationId;
        return (
          <Space size="small" wrap>
            {activeTab !== "CANCELLED" && (
              <Button
                size="small"
                type="link"
                onClick={() => router.push(`/order/detail/${detailId}`)}
              >
                View
              </Button>
            )}
            <Button
              size="small"
              type="link"
              icon={<RedoOutlined />}
              onClick={() => router.push(`/orders/create?orderId=${r.orderId}&action=repeat`)}
            >
              Repeat Order
            </Button>
            {(lowerStatus === "new" || lowerStatus === "bidding" || lowerStatus === "payment_accepted") && (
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
        );
      },
    },
  ];

  // Exact 4 live tabs
  const tabItems: Array<{ key: OrderTab; label: string }> = [
    { key: "NEW", label: "New Orders" },
    { key: "IN_PROGRESS", label: "Orders in Progress" },
    { key: "COMPLETED", label: "Completed Orders" },
    { key: "CANCELLED", label: "Cancelled Orders" },
  ];

  const hasClientFilter = Boolean(
    search.trim() || materialFilter || minWeight !== undefined || locationFilter.trim()
  );

  return (
    <div>
      <PageHeader
        title="Orders"
        subtitle="View your order details."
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

      {errorMsg && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message="Unable to load orders"
          description={errorMsg}
          action={
            <Button size="small" onClick={() => void loadOrders()}>
              Retry
            </Button>
          }
        />
      )}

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
            <DataTable<NormalizedRequestOrderRow>
              rowKey="rowKey"
              columns={columns}
              dataSource={filteredOrders}
              loading={loading}
              total={hasClientFilter ? filteredOrders.length : total}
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
              searchPlaceholder="Search need no., order no., created by, location..."
              onOpenFilter={() => setFilterOpen(true)}
              onRefresh={loadOrders}
              scrollX={1300}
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
          <Form.Item label="Pickup or Delivery Location">
            <Input
              placeholder="Filter by pickup or delivery location"
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
            />
          </Form.Item>
          <Form.Item label="Shipment Material">
            <Select
              allowClear
              placeholder="All materials"
              value={materialFilter}
              onChange={(val) => setMaterialFilter(val)}
              options={SHIPMENT_MATERIALS.map((m) => ({ value: m, label: m }))}
            />
          </Form.Item>
          <Form.Item label="Minimum Weight">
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
        title={`Cancel ${cancelOrder?.orderNumber ?? "order"}?`}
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
