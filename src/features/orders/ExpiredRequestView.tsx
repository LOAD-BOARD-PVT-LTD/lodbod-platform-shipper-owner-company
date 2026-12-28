"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ClockCircleOutlined,
  RedoOutlined } from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Descriptions,
  Modal,
  Skeleton,
  Space,
  Tag,
  Typography,
} from "antd";
import dayjs from "dayjs";
import { useRouter } from "next/navigation";
import type { BidItemDto, BidRequestDto } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import DataTable from "@/features/shared/components/DataTable";
import NepaliDateInput from "@/features/shared/components/NepaliDateInput";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { unwrapList } from "@/features/users-roles/utils";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { normalizeRequestOrderList } from "./orderUtils";
import { formatNpr } from "./constants";
import { appMessage as message } from "@/core/theme/feedback";

export function ExpiredRequestView({ id }: { id: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [bidRequest, setBidRequest] = useState<BidRequestDto | null>(null);
  const [bids, setBids] = useState<BidItemDto[]>([]);

  const [extendOpen, setExtendOpen] = useState(false);
  const [newExpiryDate, setNewExpiryDate] = useState<string | null>(
    dayjs().add(3, "day").format("YYYY-MM-DD")
  );
  const [extending, setExtending] = useState(false);

  const fetchExpired = useCallback(async () => {
    const [reqRes, bidsRes] = await Promise.all([
      bffProxy<BidRequestDto>(`order/bid-request/${id}`),
      bffProxy<unknown>("order/bids", { query: { page: 1, limit: 100 } }),
    ]);
    let req: BidRequestDto | null = null;
    if (reqRes.success && reqRes.data) {
      req = reqRes.data;
    } else {
      const listRes = await bffProxy<unknown>("order/requestandorder", {
        query: { page: 1, limit: 50 },
      });
      if (listRes.success && listRes.data) {
        const rows = normalizeRequestOrderList(listRes.data);
        const matched = rows[0] ?? null;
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
    return {
      req,
      bids: bidsRes.success
        ? unwrapList<BidItemDto>(bidsRes.data, ["items", "bids", "data"])
        : [],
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
    if (!newExpiryDate) {
      message.error("Please select a new expiry date.");
      return;
    }
    setExtending(true);
    try {
      const res = await bffProxy(`order/${bidRequest?.orderId ?? id}`, {
        method: "PUT",
        body: {
          status: "BIDDING",
          expiresAt: `${newExpiryDate}T18:00:00Z`,
        },
      });
      if (res.success) {
        message.success(`Request expiry extended to ${newExpiryDate} and reopened for bidding.`);
        setExtendOpen(false);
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
              onClick={() => setExtendOpen(true)}
            >
              Extend Expiry
            </Button>
          </Space>
        }
      />

      <Alert
        type="warning"
        showIcon
        style={{ marginBottom: 16 }}
        message="This bidding window has expired"
        description="Extend the expiry date to reopen bidding for carriers, or clone this request as a new order."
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

      <Modal
        open={extendOpen}
        title="Extend Bid Request Expiry"
        onCancel={() => setExtendOpen(false)}
        onOk={handleExtendExpiry}
        confirmLoading={extending}
        okText="Reopen & Extend"
      >
        <Typography.Paragraph>
          Select a new expiry date (AD or BS) to reopen this freight request:
        </Typography.Paragraph>
        <NepaliDateInput value={newExpiryDate} onChange={(ad) => setNewExpiryDate(ad)} />
      </Modal>
    </div>
  );
}

export default ExpiredRequestView;
