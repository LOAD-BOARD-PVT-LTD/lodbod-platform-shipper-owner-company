"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { UserOutlined } from "@ant-design/icons";
import { Alert, Button, Form, Select, Space, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import { useAppStore } from "@/core/store/useAppStore";
import { color } from "@/core/theme/tokens";
import { appMessage as message } from "@/core/theme/feedback";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatNpr } from "./constants";
import {
  extractListTotal,
  formatScheduleWindow,
  normalizeRequestOrderList,
  type NormalizedRequestOrderRow,
} from "./orderUtils";

export function BidRequestsView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const canViewDetail = hasPermission(userProfile, [
    "bid_request:list_all",
    "bid_request:detail",
    "bid_request:update",
    "order:detail",
  ]);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [items, setItems] = useState<NormalizedRequestOrderRow[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | undefined>(undefined);
  const [filterOpen, setFilterOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const fetchItems = useCallback(async () => {
    try {
      const query: Record<string, string | number | boolean | undefined> = {
        page,
        limit: pageSize,
      };
      if (statusFilter) {
        query.status = statusFilter;
      }

      const res = await bffProxy<unknown>("order/requestandorder", { query });
      if (res.success && res.data) {
        const rows = normalizeRequestOrderList(res.data);
        if (rows.length > 0) {
          return {
            rows,
            total: res.meta?.total ?? extractListTotal(res.data, rows.length),
            errorMsg: null,
          };
        }
      }

      const bidsRes = await bffProxy<unknown>("order/bids", { query });
      if (!bidsRes.success) {
        return {
          rows: [] as NormalizedRequestOrderRow[],
          total: 0,
          errorMsg:
            bidsRes.error?.message ?? res.error?.message ?? "Failed to load bid requests.",
        };
      }
      if (!bidsRes.data) {
        return { rows: [] as NormalizedRequestOrderRow[], total: 0, errorMsg: null };
      }
      const bidRows = normalizeRequestOrderList(bidsRes.data);
      return {
        rows: bidRows,
        total: bidsRes.meta?.total ?? extractListTotal(bidsRes.data, bidRows.length),
        errorMsg: null,
      };
    } catch (err) {
      return {
        rows: [] as NormalizedRequestOrderRow[],
        total: 0,
        errorMsg: err instanceof Error ? err.message : "Failed to load bid requests.",
      };
    }
  }, [page, pageSize, statusFilter]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchItems();
      setErrorMsg(result.errorMsg);
      if (result.errorMsg) message.error(result.errorMsg);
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
        setErrorMsg(result.errorMsg);
        if (result.errorMsg) message.error(result.errorMsg);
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
        br.pickup.toLowerCase().includes(q) ||
        br.drop.toLowerCase().includes(q)
    );
  }, [items, search]);

  // Exact 7 live columns matching BidRequestList.tsx
  const columns: ColumnsType<NormalizedRequestOrderRow> = [
    {
      title: "No.",
      key: "no",
      render: (_, r) => (
        <div>
          <div>
            <Typography.Text strong>{r.needNumber}</Typography.Text>
          </div>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {r.requestNumber}
          </Typography.Text>
        </div>
      ),
    },
    {
      title: "Pickup",
      dataIndex: "pickup",
      key: "pickup",
      render: (val: string, r) => (
        <div>
          <div>{val}</div>
          {(r.pickupDate || r.pickupTimeFrom) && (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {formatScheduleWindow(r.pickupDate, r.pickupTimeFrom, r.pickupTimeTo)}
            </Typography.Text>
          )}
        </div>
      ),
    },
    {
      title: "Drop",
      dataIndex: "drop",
      key: "drop",
      render: (val: string, r) => (
        <div>
          <div>{val}</div>
          {(r.deliveryDate || r.deliveryTimeFrom) && (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {formatScheduleWindow(r.deliveryDate, r.deliveryTimeFrom, r.deliveryTimeTo)}
            </Typography.Text>
          )}
        </div>
      ),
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
    ...(canViewDetail
      ? [
          {
            title: "Action",
            key: "action",
            fixed: "right" as const,
            render: (_: unknown, r: NormalizedRequestOrderRow) => {
              const targetId = r.vehicleSpecificationId || r.bidRequestId || r.orderId;
              return (
                <Space size="small">
                  <Button
                    size="small"
                    type="link"
                    onClick={() => router.push(`/orders/bid-requests/${targetId}`)}
                  >
                    View
                  </Button>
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

      {errorMsg && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message="Unable to load bid requests"
          description={errorMsg}
          action={
            <Button size="small" onClick={() => void loadData()}>
              Retry
            </Button>
          }
        />
      )}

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
        searchPlaceholder="Search need no., request no., pickup, drop..."
        onOpenFilter={() => setFilterOpen(true)}
        onRefresh={loadData}
        scrollX={1100}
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
