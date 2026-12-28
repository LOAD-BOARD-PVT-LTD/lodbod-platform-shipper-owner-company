"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Button, Card, Descriptions, Space, Tag, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useSearchParams } from "next/navigation";
import type { BidItemDto, OrderDto } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import MapCanvas from "@/features/shared/components/MapCanvas";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { unwrapList } from "@/features/users-roles/utils";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatNpr } from "./constants";
import { appMessage as message } from "@/core/theme/feedback";

export function BidHistoryView({ id }: { id: string }) {
  const searchParams = useSearchParams();
  // Graceful fallback if ?bidRequestId= is omitted
  const bidRequestIdParam = searchParams.get("bidRequestId");

  const [loading, setLoading] = useState(true);
  const [order, setOrder] = useState<OrderDto | null>(null);
  const [bids, setBids] = useState<BidItemDto[]>([]);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const fetchHistory = useCallback(async () => {
    const [orderRes, bidsRes] = await Promise.all([
      bffProxy<OrderDto>(`order/${id}`),
      bffProxy<unknown>("order/bid-history", { query: { page: 1, limit: 100 } }),
    ]);
    return {
      order: orderRes.success && orderRes.data ? orderRes.data : null,
      bids: bidsRes.success
        ? unwrapList<BidItemDto>(bidsRes.data, ["items", "bids", "data"])
        : [],
    };
  }, [id]);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchHistory();
      if (res.order) setOrder(res.order);
      setBids(res.bids);
    } finally {
      setLoading(false);
    }
  }, [fetchHistory]);

  useEffect(() => {
    let active = true;
    fetchHistory()
      .then((res) => {
        if (!active) return;
        if (res.order) setOrder(res.order);
        setBids(res.bids);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchHistory]);

  const filteredBids = useMemo(() => {
    const numId = Number(id);
    const reqNum = bidRequestIdParam ? Number(bidRequestIdParam) : null;
    const matched = bids.filter((b) => {
      if (reqNum && Number.isFinite(reqNum)) {
        return b.bidRequestId === reqNum || b.orderId === numId;
      }
      return b.orderId === numId || b.bidRequestId === numId;
    });
    return matched.length > 0 ? matched : bids;
  }, [bids, id, bidRequestIdParam]);

  const handleCancelOrder = async () => {
    setCancelling(true);
    try {
      const res = await bffProxy(`order/${id}`, {
        method: "PUT",
        body: { status: "CANCELLED" },
      });
      if (res.success) {
        message.success("Order cancelled.");
        setCancelOpen(false);
        await loadHistory();
      } else {
        message.error(res.error?.message ?? "Failed to cancel order.");
      }
    } finally {
      setCancelling(false);
    }
  };

  const columns: ColumnsType<BidItemDto> = [
    {
      title: "Bid ID",
      dataIndex: "bidId",
      render: (val: number, r) => (
        <Space>
          <Typography.Text strong>BID-{val}</Typography.Text>
          {bidRequestIdParam && String(r.bidRequestId) === bidRequestIdParam && (
            <Tag color="orange">Selected Request</Tag>
          )}
        </Space>
      ),
    },
    {
      title: "Vehicle Owner",
      dataIndex: "vehicleOwnerName",
    },
    {
      title: "Vehicle Number",
      dataIndex: "vehicleNumber",
      render: (v: string) => <Tag color="blue">{v}</Tag>,
    },
    {
      title: "Bid Amount",
      dataIndex: "bidAmount",
      sorter: (a, b) => a.bidAmount - b.bidAmount,
      render: (amt: number) => (
        <Typography.Text strong style={{ color: color.PRIMARY }}>
          {formatNpr(amt)}
        </Typography.Text>
      ),
    },
    {
      title: "Remarks",
      dataIndex: "remarks",
      render: (r?: string) => r || "—",
    },
    {
      title: "Bid Status",
      dataIndex: "status",
      render: (s: string) => <StatusTag status={s} />,
    },
    {
      title: "Submitted At",
      dataIndex: "createdAt",
      render: (d: string) => new Date(d).toLocaleString(),
    },
  ];

  return (
    <div>
      <PageHeader
        title={`Bid History ${order ? `— ${order.orderCode}` : `#${id}`}`}
        subtitle={
          bidRequestIdParam
            ? `Showing bid history filtered for Bid Request #${bidRequestIdParam}.`
            : "Showing full bid history for this order."
        }
        backHref="/orders"
        breadcrumbs={[
          { title: "Requests & Bids", href: "/orders" },
          { title: "Bid History" },
        ]}
        extra={
          order &&
          !["COMPLETED", "CANCELLED"].includes(order.status) && (
            <Button danger onClick={() => setCancelOpen(true)}>
              Cancel Order
            </Button>
          )
        }
      />

      {!bidRequestIdParam && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="Viewing complete order bid history (no specific bidRequestId filter provided)."
        />
      )}

      {order && (
        <Card style={{ marginBottom: 16, borderRadius: 10 }}>
          <Descriptions bordered column={{ xs: 1, sm: 3 }} size="small" style={{ marginBottom: 16 }}>
            <Descriptions.Item label="Order Code">{order.orderCode}</Descriptions.Item>
            <Descriptions.Item label="Route">
              {order.pickup.locationName} → {order.delivery.locationName}
            </Descriptions.Item>
            <Descriptions.Item label="Status">
              <StatusTag status={order.status} />
            </Descriptions.Item>
          </Descriptions>
          <MapCanvas
            center={{
              lat: (order.pickup.lat + order.delivery.lat) / 2,
              lng: (order.pickup.lng + order.delivery.lng) / 2,
            }}
            zoom={7}
            height={220}
            markers={[
              {
                id: "pickup",
                lat: order.pickup.lat,
                lng: order.pickup.lng,
                title: "Pickup",
                color: color.SUCCESS,
              },
              {
                id: "delivery",
                lat: order.delivery.lat,
                lng: order.delivery.lng,
                title: "Delivery",
                color: color.PRIMARY,
              },
            ]}
            routePoints={[
              { lat: order.pickup.lat, lng: order.pickup.lng },
              { lat: order.delivery.lat, lng: order.delivery.lng },
            ]}
          />
        </Card>
      )}

      <DataTable<BidItemDto>
        rowKey="bidId"
        columns={columns}
        dataSource={filteredBids}
        loading={loading}
        onRefresh={loadHistory}
      />

      <ConfirmModal
        open={cancelOpen}
        title="Cancel Order?"
        description="Are you sure you want to cancel this order and notify active bidders?"
        confirmText="Cancel Order"
        danger
        loading={cancelling}
        onConfirm={handleCancelOrder}
        onCancel={() => setCancelOpen(false)}
      />
    </div>
  );
}

export default BidHistoryView;
