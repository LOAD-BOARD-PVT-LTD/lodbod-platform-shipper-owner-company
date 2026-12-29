"use client";

import React, { useCallback, useEffect, useState } from "react";
import { FileTextOutlined } from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Modal,
  Row,
  Skeleton,
  Space,
  Typography,
} from "antd";
import dayjs from "dayjs";
import { useRouter } from "next/navigation";
import type {
  BidItemDto,
  DigitalContractDto,
  OrderDto,
} from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import { appMessage as message } from "@/core/theme/feedback";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import EmptyState from "@/features/shared/components/EmptyState";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { sanitizeHtml } from "@/features/shared/utils/sanitizeHtml";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { formatNpr } from "./constants";

export function BidDetailsView({ bidId }: { bidId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [bid, setBid] = useState<BidItemDto | null>(null);
  const [order, setOrder] = useState<OrderDto | null>(null);
  const [digitalContract, setDigitalContract] = useState<DigitalContractDto | null>(null);
  const [contractOpen, setContractOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const fetchDetail = useCallback(async () => {
    const [reqRes, bidsRes, dcByIdRes, dcGlobalRes] = await Promise.all([
      bffProxy<unknown>(`order/bid-request/${bidId}`),
      bffProxy<unknown>("order/bids", { query: { page: 1, limit: 100 } }),
      bffProxy<unknown>(`order/digital-contract/${bidId}`),
      bffProxy<unknown>("order/digital-contract"),
    ]);

    const numId = Number(bidId);
    const allBids = bidsRes.success
      ? unwrapList<BidItemDto>(bidsRes.data, ["items", "bids", "data"])
      : [];

    const found: BidItemDto | null =
      allBids.find((b) => b.bidId === numId || b.bidRequestId === numId) ??
      (() => {
        if (reqRes.success && reqRes.data && typeof reqRes.data === "object") {
          const r = reqRes.data as Record<string, unknown>;
          if ("bidId" in r || "bidRequestId" in r) {
            return {
              bidId: Number(r.bidId ?? r.bidRequestId ?? numId),
              bidRequestId: Number(r.bidRequestId ?? numId),
              orderId: Number(r.orderId ?? 0),
              vehicleOwnerId: Number(r.vehicleOwnerId ?? 0),
              vehicleOwnerName: String(r.vehicleOwnerName ?? r.shipperName ?? "Carrier"),
              vehicleId: Number(r.vehicleId ?? 0),
              vehicleNumber: String(r.vehicleNumber ?? "—"),
              driverName: typeof r.driverName === "string" ? r.driverName : undefined,
              bidAmount: Number(r.biddingFare ?? r.bidAmount ?? r.offerPrice ?? 0),
              status: String(r.status ?? "PENDING") as BidItemDto["status"],
              remarks: typeof r.remarks === "string" ? r.remarks : undefined,
              createdAt: String(r.createdAt ?? new Date().toISOString()),
            };
          }
        }
        return null;
      })();

    let fetchedOrder: OrderDto | null = null;
    if (found?.orderId) {
      const ordRes = await bffProxy<OrderDto>(`order/${found.orderId}`);
      if (ordRes.success && ordRes.data) fetchedOrder = ordRes.data;
    }

    const dcSource = dcByIdRes.success && dcByIdRes.data ? dcByIdRes.data : dcGlobalRes.data;
    const dcList = dcSource
      ? unwrapList<DigitalContractDto>(dcSource, ["items", "data"])
      : [];
    const dc =
      dcList.length > 0
        ? dcList[0]
        : dcSource && !Array.isArray(dcSource) && typeof dcSource === "object" && "template" in dcSource
        ? (dcSource as DigitalContractDto)
        : null;

    return { found, fetchedOrder, dc };
  }, [bidId]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchDetail();
      setBid(res.found);
      setOrder(res.fetchedOrder);
      setDigitalContract(res.dc);
    } finally {
      setLoading(false);
    }
  }, [fetchDetail]);

  useEffect(() => {
    let active = true;
    fetchDetail()
      .then((res) => {
        if (!active) return;
        setBid(res.found);
        setOrder(res.fetchedOrder);
        setDigitalContract(res.dc);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchDetail]);

  const pickupPassed = order?.pickup?.date
    ? dayjs(order.pickup.date).isBefore(dayjs(), "day")
    : false;

  const handleCancelBid = async () => {
    if (!bid) return;
    setCancelling(true);
    try {
      const res = await bffProxy("order/bid-request/cancel", {
        method: "POST",
        body: {
          bidId: bid.bidId,
          bidRequestId: bid.bidRequestId || bid.bidId,
          orderId: bid.orderId,
        },
      });
      if (res.success) {
        message.success("Bid cancelled successfully.");
        setCancelOpen(false);
        await loadData();
      } else {
        message.error(res.error?.message ?? "Failed to cancel bid.");
      }
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <Card style={{ borderRadius: 10 }}>
        <Skeleton active paragraph={{ rows: 7 }} />
      </Card>
    );
  }

  if (!bid) {
    return (
      <EmptyState
        title="Bid details unavailable"
        description={`No bid record found for ID ${bidId}.`}
        actionLabel="Back to Requests & Bids"
        onAction={() => router.push("/orders")}
      />
    );
  }

  return (
    <div>
      <PageHeader
        title={`Bid Details — BID-${bid.bidId}`}
        subtitle={`Carrier: ${bid.vehicleOwnerName} • Vehicle: ${bid.vehicleNumber}`}
        backHref="/orders"
        breadcrumbs={[
          { title: "Requests & Bids", href: "/orders" },
          { title: `BID-${bid.bidId}` },
        ]}
        extra={
          <Space>
            <StatusTag status={bid.status} />
            {digitalContract && (
              <Button icon={<FileTextOutlined />} onClick={() => setContractOpen(true)}>
                Show Contract
              </Button>
            )}
            {!pickupPassed && bid.status !== "CANCELLED" && (
              <Button danger onClick={() => setCancelOpen(true)}>
                Cancel Bid
              </Button>
            )}
          </Space>
        }
      />

      {pickupPassed && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message="Cancellation Not Allowed"
          description="This bid cannot be cancelled because the scheduled pickup date has already passed."
        />
      )}

      <Row gutter={[16, 16]}>
        <Col xs={24} md={12}>
          <Card title="Bid & Vehicle Summary" style={{ borderRadius: 10, height: "100%" }}>
            <Descriptions bordered column={1} size="small">
              <Descriptions.Item label="Bid Amount">
                <Typography.Text strong style={{ color: color.PRIMARY, fontSize: 16 }}>
                  {formatNpr(bid.bidAmount)}
                </Typography.Text>
              </Descriptions.Item>
              <Descriptions.Item label="Vehicle Owner">{bid.vehicleOwnerName}</Descriptions.Item>
              <Descriptions.Item label="Vehicle Number">{bid.vehicleNumber}</Descriptions.Item>
              <Descriptions.Item label="Assigned Driver">
                {bid.driverName || "Pending Assignment"}
              </Descriptions.Item>
              <Descriptions.Item label="Remarks">{bid.remarks || "—"}</Descriptions.Item>
            </Descriptions>
          </Card>
        </Col>

        <Col xs={24} md={12}>
          <Card title="Shipment & Schedule Details" style={{ borderRadius: 10, height: "100%" }}>
            {order ? (
              <Descriptions bordered column={1} size="small">
                <Descriptions.Item label="Order Code">{order.orderCode}</Descriptions.Item>
                <Descriptions.Item label="Pickup">
                  {order.pickup.locationName} — {order.pickup.date} ({order.pickup.startTime}–
                  {order.pickup.endTime})
                </Descriptions.Item>
                <Descriptions.Item label="Delivery">
                  {order.delivery.locationName} — {order.delivery.date} ({order.delivery.startTime}
                  –{order.delivery.endTime})
                </Descriptions.Item>
                <Descriptions.Item label="Materials">
                  {order.shipmentMaterials.join(", ")}
                </Descriptions.Item>
                <Descriptions.Item label="Total Weight">
                  {order.totalWeight} {order.unitName}
                </Descriptions.Item>
              </Descriptions>
            ) : (
              <Typography.Text type="secondary">
                Order #{bid.orderId} details unavailable.
              </Typography.Text>
            )}
          </Card>
        </Col>
      </Row>

      <Modal
        open={contractOpen}
        title={digitalContract?.title ?? "Digital Contract"}
        onCancel={() => setContractOpen(false)}
        footer={<Button onClick={() => setContractOpen(false)}>Close</Button>}
        width={680}
      >
        {digitalContract && (
          <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(digitalContract.template) }} />
        )}
      </Modal>

      <ConfirmModal
        open={cancelOpen}
        title={`Cancel Bid BID-${bid.bidId}?`}
        description="This action cannot be undone. Your bid will be withdrawn from the shipper's request."
        confirmText="Cancel Bid"
        danger
        loading={cancelling}
        onConfirm={handleCancelBid}
        onCancel={() => setCancelOpen(false)}
      />
    </div>
  );
}

export default BidDetailsView;
