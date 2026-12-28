"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  RedoOutlined,
  } from "@ant-design/icons";
import {
  Button,
  Card,
  Col,
  Descriptions,
  Input,
  Modal,
  Row,
  Skeleton,
  Space,
  Table,
  Tag,
  Timeline,
  Typography,
} from "antd";
import { useRouter } from "next/navigation";
import type { BidItemDto, OrderDto, OrderVehicleSpecificationDto } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import EmptyState from "@/features/shared/components/EmptyState";
import MapCanvas from "@/features/shared/components/MapCanvas";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { unwrapList } from "@/features/users-roles/utils";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatNpr } from "./constants";
import { appMessage as message } from "@/core/theme/feedback";

export interface OrderDetailViewProps {
  orderId: string;
  orderType?: string;
}

export function OrderDetailView({ orderId, orderType }: OrderDetailViewProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [order, setOrder] = useState<OrderDto | null>(null);
  const [bids, setBids] = useState<BidItemDto[]>([]);

  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);

  const fetchDetail = useCallback(async () => {
    const [orderRes, bidsRes] = await Promise.all([
      bffProxy<OrderDto>(`order/${orderId}`),
      bffProxy<unknown>("order/bids", { query: { page: 1, limit: 50 } }),
    ]);
    const numId = Number(orderId);
    const allBids = bidsRes.success
      ? unwrapList<BidItemDto>(bidsRes.data, ["items", "bids", "data"])
      : [];
    return {
      order: orderRes.success && orderRes.data ? orderRes.data : null,
      bids: allBids.filter((b) => b.orderId === numId || b.bidRequestId === numId),
    };
  }, [orderId]);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchDetail();
      if (result.order) setOrder(result.order);
      setBids(result.bids);
    } finally {
      setLoading(false);
    }
  }, [fetchDetail]);

  useEffect(() => {
    let active = true;
    fetchDetail()
      .then((result) => {
        if (!active) return;
        if (result.order) setOrder(result.order);
        setBids(result.bids);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchDetail]);

  const handleCancelOrder = async () => {
    if (!order) return;
    setCancelling(true);
    try {
      const res = await bffProxy(`order/${order.orderId}`, {
        method: "PUT",
        body: { status: "CANCELLED", reason: cancelReason },
      });
      if (res.success) {
        message.success(`Order ${order.orderCode} cancelled.`);
        setCancelModalOpen(false);
        await loadDetail();
      } else {
        message.error(res.error?.message ?? "Unable to cancel order.");
      }
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <Card style={{ borderRadius: 10 }}>
        <Skeleton active paragraph={{ rows: 8 }} />
      </Card>
    );
  }

  if (!order) {
    return (
      <EmptyState
        title="Order not found"
        description={`No order matched identifier "${orderId}".`}
        actionLabel="Back to Orders"
        onAction={() => router.push("/order")}
      />
    );
  }

  const canCancel = !["COMPLETED", "CANCELLED"].includes(order.status);

  const timelineItems = [
    {
      color: "green",
      dot: <CheckCircleOutlined />,
      children: `Order Created (${order.orderCode}) — ${new Date(order.createdAt).toLocaleString()}`,
    },
    {
      color: order.status === "DRAFT" ? "gray" : "blue",
      dot: <ClockCircleOutlined />,
      children:
        order.status === "DRAFT"
          ? "Saved as Draft (awaiting submission)"
          : "Published for Carrier Bidding",
    },
    {
      color:
        order.status === "IN_PROGRESS" || order.status === "COMPLETED" ? "green" : "gray",
      children:
        order.status === "IN_PROGRESS"
          ? "Trip Dispatched & En Route"
          : order.status === "COMPLETED"
          ? "Delivery Completed & Settled"
          : order.status === "CANCELLED"
          ? "Order Cancelled"
          : "Awaiting Bid Acceptance & Dispatch",
    },
  ];

  return (
    <div>
      <PageHeader
        title={`Order ${order.orderCode}`}
        subtitle={`Shipper: ${order.shipperName}${orderType ? ` • View: ${orderType}` : ""}`}
        backHref="/order"
        breadcrumbs={[
          { title: "Orders", href: "/order" },
          { title: order.orderCode },
        ]}
        extra={
          <Space wrap>
            <StatusTag status={order.status} />
            <Button
              icon={<RedoOutlined />}
              onClick={() =>
                router.push(`/orders/create?orderId=${order.orderId}&action=repeat`)
              }
            >
              Repeat Order
            </Button>
            {canCancel && (
              <Button
                danger
                icon={<CloseCircleOutlined />}
                onClick={() => setCancelModalOpen(true)}
              >
                Cancel Order
              </Button>
            )}
          </Space>
        }
      />

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={16}>
          <Card title="Route Map" style={{ marginBottom: 16, borderRadius: 10 }}>
            <MapCanvas
              center={{
                lat: (order.pickup.lat + order.delivery.lat) / 2,
                lng: (order.pickup.lng + order.delivery.lng) / 2,
              }}
              zoom={7}
              height={320}
              markers={[
                {
                  id: "pickup",
                  lat: order.pickup.lat,
                  lng: order.pickup.lng,
                  title: "Pickup",
                  subtitle: order.pickup.locationName,
                  color: color.SUCCESS,
                },
                {
                  id: "delivery",
                  lat: order.delivery.lat,
                  lng: order.delivery.lng,
                  title: "Delivery",
                  subtitle: order.delivery.locationName,
                  color: color.PRIMARY,
                },
              ]}
              routePoints={[
                { lat: order.pickup.lat, lng: order.pickup.lng },
                { lat: order.delivery.lat, lng: order.delivery.lng },
              ]}
            />
          </Card>

          <Card title="Shipment & Contact Details" style={{ marginBottom: 16, borderRadius: 10 }}>
            <Descriptions bordered column={{ xs: 1, sm: 2 }} size="small">
              <Descriptions.Item label="Materials">
                {order.shipmentMaterials.join(", ")}
              </Descriptions.Item>
              <Descriptions.Item label="Nature">
                {order.shipmentNature.join(", ") || "Standard"}
              </Descriptions.Item>
              <Descriptions.Item label="Total Weight">
                {order.totalWeight} {order.unitName}
              </Descriptions.Item>
              <Descriptions.Item label="Estimated Price">
                <Typography.Text strong>{formatNpr(order.estimatedPrice)}</Typography.Text>
              </Descriptions.Item>
              <Descriptions.Item label="Pickup Location">
                {order.pickup.resolvedLabel || order.pickup.locationName}
              </Descriptions.Item>
              <Descriptions.Item label="Delivery Location">
                {order.delivery.resolvedLabel || order.delivery.locationName}
              </Descriptions.Item>
              <Descriptions.Item label="Pickup Schedule">
                {order.pickup.date} ({order.pickup.startTime} – {order.pickup.endTime})
              </Descriptions.Item>
              <Descriptions.Item label="Delivery Schedule">
                {order.delivery.date} ({order.delivery.startTime} – {order.delivery.endTime})
              </Descriptions.Item>
              <Descriptions.Item label="Pickup Contact">
                {order.pickup.contactPersonName} ({order.pickup.contactPersonNumber})
              </Descriptions.Item>
              <Descriptions.Item label="Delivery Contact">
                {order.delivery.contactPersonName} ({order.delivery.contactPersonNumber})
              </Descriptions.Item>
            </Descriptions>
          </Card>

          <Card title="Vehicle Specifications" style={{ marginBottom: 16, borderRadius: 10 }}>
            <Table<OrderVehicleSpecificationDto>
              rowKey="vehicleSpecificationId"
              pagination={false}
              dataSource={order.vehicleSpecifications}
              columns={[
                {
                  title: "Vehicle Type",
                  dataIndex: "vehicleTypeName",
                  render: (v: string) => (
                    <Space>
                      <CarOutlined style={{ color: color.PRIMARY }} />
                      <span>{v}</span>
                    </Space>
                  ),
                },
                {
                  title: "Weight",
                  key: "weight",
                  render: (_, r) => `${r.weight} ${r.unitName}`,
                },
                {
                  title: "Qty",
                  dataIndex: "quantity",
                  render: (q?: number) => q ?? 1,
                },
                {
                  title: "Offer Price",
                  dataIndex: "offerPrice",
                  render: (p?: number) => formatNpr(p),
                },
                {
                  title: "Remarks",
                  dataIndex: "remarks",
                  render: (rem?: string) => rem || "—",
                },
                {
                  title: "Bids",
                  key: "bids",
                  render: (_, r) => (
                    <Button
                      size="small"
                      type="link"
                      onClick={() =>
                        router.push(`/orders/bid-requests/${r.vehicleSpecificationId}`)
                      }
                    >
                      Compare Bids
                    </Button>
                  ),
                },
              ]}
            />
          </Card>
        </Col>

        <Col xs={24} lg={8}>
          <Card title="Order Timeline" style={{ marginBottom: 16, borderRadius: 10 }}>
            <Timeline items={timelineItems} />
          </Card>

          <Card title={`Bid Summary (${bids.length})`} style={{ borderRadius: 10 }}>
            {bids.length === 0 ? (
              <Typography.Text type="secondary">
                No bids recorded for this order yet.
              </Typography.Text>
            ) : (
              <Space direction="vertical" style={{ width: "100%" }}>
                {bids.map((b) => (
                  <Card key={b.bidId} size="small" type="inner">
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <Typography.Text strong>{b.vehicleOwnerName}</Typography.Text>
                      <StatusTag status={b.status} />
                    </div>
                    <div style={{ fontSize: 12, color: color.TEXT }}>{b.vehicleNumber}</div>
                    <div style={{ marginTop: 4, fontWeight: 700, color: color.PRIMARY }}>
                      {formatNpr(b.bidAmount)}
                    </div>
                    {b.remarks && (
                      <Tag style={{ marginTop: 4 }} color="default">
                        {b.remarks}
                      </Tag>
                    )}
                  </Card>
                ))}
              </Space>
            )}
          </Card>
        </Col>
      </Row>

      <Modal
        open={cancelModalOpen}
        title={`Cancel Order ${order.orderCode}`}
        onCancel={() => setCancelModalOpen(false)}
        onOk={handleCancelOrder}
        okText="Confirm Cancellation"
        okButtonProps={{ danger: true }}
        confirmLoading={cancelling}
      >
        <Typography.Paragraph>
          Please provide a cancellation reason. Frequent cancellations may affect account standing.
        </Typography.Paragraph>
        <Input.TextArea
          rows={3}
          placeholder="Reason for cancellation..."
          value={cancelReason}
          onChange={(e) => setCancelReason(e.target.value)}
        />
      </Modal>
    </div>
  );
}

export default OrderDetailView;
