"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ClockCircleOutlined, RedoOutlined } from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Skeleton,
  Space,
  Tag,
  Typography,
} from "antd";
import { useRouter } from "next/navigation";
import type { BidItemDto, BidRequestDto } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import { appMessage as message } from "@/core/theme/feedback";
import DataTable from "@/features/shared/components/DataTable";
import EmptyState from "@/features/shared/components/EmptyState";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { formatNpr } from "./constants";
import { normalizeRequestOrderList } from "./orderUtils";

export function ExpiredRequestView({ id }: { id: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [bidRequest, setBidRequest] = useState<BidRequestDto | null>(null);
  const [bids, setBids] = useState<BidItemDto[]>([]);
  const [extending, setExtending] = useState(false);

  const fetchExpired = useCallback(async () => {
    const [specRes, reqRes, bidsRes] = await Promise.all([
      bffProxy<unknown>(`order/vehicle-specification/${id}`),
      bffProxy<BidRequestDto>(`order/bid-request/${id}`),
      bffProxy<unknown>("order/bids", { query: { page: 1, limit: 100 } }),
    ]);
    let req: BidRequestDto | null = null;
    if (reqRes.success && reqRes.data) {
      req = reqRes.data;
    } else if (specRes.success && specRes.data && typeof specRes.data === "object") {
      const sp = specRes.data as Record<string, unknown>;
      const rows = normalizeRequestOrderList([sp.orderDetail ?? sp]);
      const matched = rows[0];
      if (matched) {
        req = {
          bidRequestId: matched.bidRequestId || Number(id),
          orderId: matched.orderId,
          orderCode: matched.orderNumber !== "N/A" ? matched.orderNumber : matched.needNumber,
          vehicleSpecificationId: matched.vehicleSpecificationId || Number(id),
          vehicleTypeName: matched.vehicleTypeName,
          shipperName: matched.createdBy,
          pickupLocation: matched.pickup,
          deliveryLocation: matched.drop,
          pickupDate: matched.pickupDate ?? "",
          deliveryDate: matched.deliveryDate ?? "",
          weight: matched.weightValue,
          unitName: "Ton",
          offerPrice: matched.bestBidPrice ?? 0,
          bidCount: matched.noOfBids,
          status: "EXPIRED",
          expiresAt: matched.expiredAt ?? new Date().toISOString(),
          createdAt: matched.expiredAt ?? new Date().toISOString(),
        };
      }
    }

    if (!req) {
      const listRes = await bffProxy<unknown>("order/requestandorder", {
        query: { page: 1, limit: 50 },
      });
      if (listRes.success && listRes.data) {
        const num = Number(id);
        const rows = normalizeRequestOrderList(listRes.data);
        const matched =
          rows.find(
            (r) =>
              r.vehicleSpecificationId === num ||
              r.bidRequestId === num ||
              r.orderId === num
          ) ?? null;
        if (matched) {
          req = {
            bidRequestId: matched.bidRequestId,
            orderId: matched.orderId,
            orderCode: matched.orderNumber !== "N/A" ? matched.orderNumber : matched.needNumber,
            vehicleSpecificationId: matched.vehicleSpecificationId,
            vehicleTypeName: matched.vehicleTypeName,
            shipperName: matched.createdBy,
            pickupLocation: matched.pickup,
            deliveryLocation: matched.drop,
            pickupDate: matched.pickupDate ?? "",
            deliveryDate: matched.deliveryDate ?? "",
            weight: matched.weightValue,
            unitName: "Ton",
            offerPrice: matched.bestBidPrice ?? 0,
            bidCount: matched.noOfBids,
            status: "EXPIRED",
            expiresAt: matched.expiredAt ?? new Date().toISOString(),
            createdAt: matched.expiredAt ?? new Date().toISOString(),
          };
        }
      }
    }

    const num = Number(id);
    const specBids = specRes.success
      ? unwrapList<BidItemDto>(specRes.data, ["bidRequests", "items", "bids", "data"])
      : [];
    const fallbackBids = bidsRes.success
      ? unwrapList<BidItemDto>(bidsRes.data, ["items", "bids", "data"]).filter(
          (b) =>
            b.bidRequestId === (req?.bidRequestId ?? num) ||
            (req?.orderId ? b.orderId === req.orderId : false)
        )
      : [];
    return {
      req,
      bids: specBids.length > 0 ? specBids : fallbackBids,
    };
  }, [id]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchExpired();
      setBidRequest(res.req);
      setBids(res.bids);
    } finally {
      setLoading(false);
    }
  }, [fetchExpired]);

  useEffect(() => {
    let active = true;
    fetchExpired()
      .then((res) => {
        if (!active) return;
        setBidRequest(res.req);
        setBids(res.bids);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchExpired]);

  const handleExtendExpiry = async () => {
    setExtending(true);
    try {
      const targetId = bidRequest?.vehicleSpecificationId || Number(id);
      const res = await bffProxy(`order/extend-expiry-time/${targetId}`, {
        method: "PUT",
        body: {},
      });
      if (res.success) {
        message.success("Request extended for 1 hour and reopened for bidding.");
        await loadData();
      } else {
        message.error(res.error?.message ?? "Failed to extend request expiry.");
      }
    } finally {
      setExtending(false);
    }
  };

  if (loading) {
    return (
      <Card style={{ borderRadius: 10 }}>
        <Skeleton active paragraph={{ rows: 6 }} />
      </Card>
    );
  }

  if (!bidRequest && bids.length === 0) {
    return (
      <EmptyState
        title="Expired request not found"
        description={`No expired request record matched ID "${id}".`}
        actionLabel="Back to Requests & Bids"
        onAction={() => router.push("/orders")}
      />
    );
  }

  return (
    <div>
      <PageHeader
        title={`Expired Bid Request ${bidRequest ? `— ${bidRequest.orderCode}` : `#${id}`}`}
        subtitle="Review expired request bids and extend the bidding deadline if needed."
        backHref="/orders"
        breadcrumbs={[
          { title: "Requests & Bids", href: "/orders" },
          { title: "Expired Request" },
        ]}
        extra={
          <Space>
            {bidRequest && (
              <Button
                icon={<RedoOutlined />}
                onClick={() =>
                  router.push(`/orders/create?orderId=${bidRequest.orderId}&action=repeat`)
                }
              >
                Clone as New Request
              </Button>
            )}
            <Button
              type="primary"
              icon={<ClockCircleOutlined />}
              loading={extending}
              onClick={handleExtendExpiry}
            >
              Re-Process / Extend Expiry
            </Button>
          </Space>
        }
      />

      <Alert
        type="warning"
        showIcon
        style={{ marginBottom: 16 }}
        message="This bidding window has expired"
        description="Re-process to extend the expiry window, or clone this request as a new order."
      />

      {bidRequest && (
        <Card style={{ marginBottom: 16, borderRadius: 10 }}>
          <Descriptions bordered column={{ xs: 1, sm: 2, md: 3 }} size="small">
            <Descriptions.Item label="Order Code">{bidRequest.orderCode}</Descriptions.Item>
            <Descriptions.Item label="Vehicle Type">
              {bidRequest.vehicleTypeName}
            </Descriptions.Item>
            <Descriptions.Item label="Status">
              <StatusTag status="EXPIRED" />
            </Descriptions.Item>
            <Descriptions.Item label="Pickup">{bidRequest.pickupLocation}</Descriptions.Item>
            <Descriptions.Item label="Delivery">{bidRequest.deliveryLocation}</Descriptions.Item>
            <Descriptions.Item label="Offer Price">
              <Typography.Text strong>{formatNpr(bidRequest.offerPrice)}</Typography.Text>
            </Descriptions.Item>
          </Descriptions>
        </Card>
      )}

      <DataTable<BidItemDto>
        rowKey="bidId"
        dataSource={bids}
        loading={loading}
        onRefresh={loadData}
        columns={[
          { title: "Carrier", dataIndex: "vehicleOwnerName" },
          {
            title: "Vehicle",
            dataIndex: "vehicleNumber",
            render: (v: string) => <Tag color="blue">{v}</Tag>,
          },
          {
            title: "Bid Fare",
            dataIndex: "bidAmount",
            render: (a: number) => (
              <Typography.Text strong style={{ color: color.PRIMARY }}>
                {formatNpr(a)}
              </Typography.Text>
            ),
          },
          { title: "Remarks", dataIndex: "remarks", render: (r?: string) => r || "—" },
          { title: "Status", render: () => <StatusTag status="EXPIRED" /> },
        ]}
      />
    </div>
  );
}

export default ExpiredRequestView;
