"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { UserOutlined } from "@ant-design/icons";
import { Button, Form, Select, Space, Tag, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import { useAppStore } from "@/core/store/useAppStore";
import { color } from "@/core/theme/tokens";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatNpr } from "./constants";
import {
  extractListTotal,
  normalizeRequestOrderList,
  type NormalizedRequestOrderRow,
} from "./orderUtils";

export function BidRequestsView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const canViewDetail = hasPermission(userProfile, [
    "bid_request:detail",
    "bid_request:delete",
    "bid_request:update",
    "order:detail",
  ]);

  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<NormalizedRequestOrderRow[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | undefined>(undefined);
  const [filterOpen, setFilterOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const fetchItems = useCallback(async () => {
    const query: Record<string, string | number | boolean | undefined> = {
      page,
      limit: pageSize,
    };
    if (statusFilter) {
      query.status = statusFilter;
    }
    const res = await bffProxy<unknown>("order/requestandorder", { query });
    if (!res.success || !res.data) {
      return { rows: [] as NormalizedRequestOrderRow[], total: 0 };
    }
    const rows = normalizeRequestOrderList(res.data);
    return { rows, total: res.meta?.total ?? extractListTotal(res.data, rows.length) };
  }, [page, pageSize, statusFilter]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchItems();
      setItems(result.rows);
      setTotal(result.total);
    } finally {
      setLoading(false);
    }
  }, [fetchItems]);

  useEffect(() => {
    let active = true;
    fetchItems()
      .then((result) => {
        if (!active) return;
        setItems(result.rows);
        setTotal(result.total);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchItems]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (br) =>
        br.needNumber.toLowerCase().includes(q) ||
        br.requestNumber.toLowerCase().includes(q) ||
        br.vehicleTypeName.toLowerCase().includes(q) ||
        br.pickup.toLowerCase().includes(q) ||
        br.drop.toLowerCase().includes(q) ||
        br.createdBy.toLowerCase().includes(q) ||
        br.orderType.toLowerCase().includes(q)
    );
  }, [items, search]);

  const columns: ColumnsType<NormalizedRequestOrderRow> = [
    {
      title: "Need Number",
      dataIndex: "needNumber",
      key: "needNumber",
      render: (val: string) => <Typography.Text strong>{val}</Typography.Text>,
    },
    {
      title: "Request Number",
      dataIndex: "requestNumber",
      key: "requestNumber",
    },
    {
      title: "Vehicle Type",
      dataIndex: "vehicleTypeName",
      key: "vehicleType",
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
      render: (val: number | null) =>
        val !== null ? <Typography.Text strong>{formatNpr(val)}</Typography.Text> : "N/A",
    },
    {
      title: "Order Type",
      dataIndex: "orderType",
      key: "orderType",
      render: (val: string) => <Tag color="blue">{val}</Tag>,
    },
    {
      title: "No. of Bids",
      dataIndex: "noOfBids",
      key: "noOfBids",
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
    ...(canViewDetail
      ? [
          {
            title: "Action",
            key: "action",
            fixed: "right" as const,
            render: (_: unknown, r: NormalizedRequestOrderRow) => {
              const targetId = r.vehicleSpecificationId || r.bidRequestId || r.orderId;
              return (
                <Space size="small" wrap>
                  <Button
                    size="small"
                    type="link"
                    onClick={() => router.push(`/orders/bid-requests/${targetId}`)}
                  >
                    View
                  </Button>
                  <Button
                    size="small"
                    type="link"
                    onClick={() =>
                      router.push(
                        `/orders/history/${r.orderId || targetId}?bidRequestId=${r.bidRequestId || targetId}`
                      )
                    }
                  >
                    History
                  </Button>
                  {r.status.toLowerCase() === "expired" && (
                    <Button
                      size="small"
                      type="link"
                      onClick={() => router.push(`/orders/expired-request/${targetId}`)}
                    >
                      Extend
                    </Button>
                  )}
                </Space>
              );
            },
          },
        ]
      : []),
  ];

  return (
    <div>
      <PageHeader
        title="Bid Requests"
        subtitle="Compare carrier proposals across all active and completed freight bid requests."
        backHref="/orders"
        breadcrumbs={[
          { title: "Requests & Bids", href: "/orders" },
          { title: "Bid Requests" },
        ]}
      />

      <DataTable<NormalizedRequestOrderRow>
        rowKey="rowKey"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        total={search.trim() ? filtered.length : total}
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
        searchPlaceholder="Search need no., request no., route, vehicle..."
        onOpenFilter={() => setFilterOpen(true)}
        onRefresh={loadData}
        scrollX={1450}
      />

      <FilterDrawer
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        onApply={() => {
          setPage(1);
          setFilterOpen(false);
        }}
        onReset={() => {
          setStatusFilter(undefined);
          setPage(1);
          setFilterOpen(false);
        }}
      >
        <Form layout="vertical">
          <Form.Item label="Request Status">
            <Select
              allowClear
              placeholder="All statuses"
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                {
                  value: "created,bidding_in_progress,canceled_by_vehicle_owner",
                  label: "New / Bidding In Progress",
                },
                {
                  value: "bidding_accepted,acknowledge_pending_of_bidder,acknowledge_pending_of_shipper",
                  label: "Accepted / Acknowledge Pending",
                },
                { value: "payment_accepted", label: "Payment Accepted" },
                { value: "order_in_progress,pending", label: "Order In Progress" },
                { value: "completed", label: "Completed" },
                { value: "expired", label: "Expired" },
                { value: "canceled_by_shipper", label: "Cancelled By Shipper" },
              ]}
            />
          </Form.Item>
        </Form>
      </FilterDrawer>
    </div>
  );
}

export default BidRequestsView;
