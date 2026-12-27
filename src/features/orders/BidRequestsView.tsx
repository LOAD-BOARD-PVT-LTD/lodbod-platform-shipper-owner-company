"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Form, Select, Space, Tag, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import type { BidRequestDto } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatNpr } from "./constants";

export function BidRequestsView() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<BidRequestDto[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | undefined>(undefined);
  const [filterOpen, setFilterOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const fetchItems = useCallback(async () => {
    const res = await bffProxy<BidRequestDto[]>("order/bid-request", {
      query: { page: 1, limit: 100 },
    });
    return res.success && Array.isArray(res.data) ? res.data : [];
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await fetchItems());
    } finally {
      setLoading(false);
    }
  }, [fetchItems]);

  useEffect(() => {
    let active = true;
    fetchItems()
      .then((data) => {
        if (active) setItems(data);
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
    return items.filter((br) => {
      if (statusFilter && br.status !== statusFilter) return false;
      if (!q) return true;
      return (
        br.orderCode.toLowerCase().includes(q) ||
        br.shipperName.toLowerCase().includes(q) ||
        br.pickupLocation.toLowerCase().includes(q) ||
        br.deliveryLocation.toLowerCase().includes(q) ||
        br.vehicleTypeName.toLowerCase().includes(q)
      );
    });
  }, [items, statusFilter, search]);

  const columns: ColumnsType<BidRequestDto> = [
    {
      title: "Request / Order",
      dataIndex: "orderCode",
      render: (c: string, r) => (
        <div>
          <Typography.Text strong>{c}</Typography.Text>
          <div style={{ fontSize: 12, color: color.TEXT }}>REQ-{r.bidRequestId}</div>
        </div>
      ),
    },
    {
      title: "Pickup → Delivery",
      key: "route",
      render: (_, r) => (
        <div>
          <div>{r.pickupLocation} ({r.pickupDate})</div>
          <div style={{ fontSize: 12, color: color.TEXT }}>
            → {r.deliveryLocation} ({r.deliveryDate})
          </div>
        </div>
      ),
    },
    {
      title: "Vehicle & Weight",
      key: "veh",
      render: (_, r) => (
        <div>
          <div>{r.vehicleTypeName}</div>
          <Tag>{`${r.weight} ${r.unitName}`}</Tag>
        </div>
      ),
    },
    {
      title: "Offer Price",
      dataIndex: "offerPrice",
      render: (p: number) => <Typography.Text strong>{formatNpr(p)}</Typography.Text>,
    },
    {
      title: "Total Bids",
      dataIndex: "bidCount",
      render: (cnt: number) => <Tag color="orange">{cnt} Bids</Tag>,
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
        <Space>
          <Button
            size="small"
            type="link"
            onClick={() => router.push(`/orders/bid-requests/${r.bidRequestId}`)}
          >
            Compare Bids
          </Button>
          <Button
            size="small"
            type="link"
            onClick={() =>
              router.push(`/orders/history/${r.orderId}?bidRequestId=${r.bidRequestId}`)
            }
          >
            History
          </Button>
          {r.status === "EXPIRED" && (
            <Button
              size="small"
              type="link"
              onClick={() => router.push(`/orders/expired-request/${r.bidRequestId}`)}
            >
              Extend
            </Button>
          )}
        </Space>
      ),
    },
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

      <DataTable<BidRequestDto>
        rowKey="bidRequestId"
        columns={columns}
        dataSource={filtered}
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
        searchPlaceholder="Search order code, route, vehicle..."
        onOpenFilter={() => setFilterOpen(true)}
        onRefresh={loadData}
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
                { value: "NEW", label: "New" },
                { value: "ACCEPTED", label: "Accepted" },
                { value: "PAID", label: "Paid" },
                { value: "EXPIRED", label: "Expired" },
                { value: "CANCELLED", label: "Cancelled" },
              ]}
            />
          </Form.Item>
        </Form>
      </FilterDrawer>
    </div>
  );
}

export default BidRequestsView;
