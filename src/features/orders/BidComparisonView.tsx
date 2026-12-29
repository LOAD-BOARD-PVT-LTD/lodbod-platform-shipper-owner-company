"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  CreditCardOutlined,
  FileTextOutlined,
  TagOutlined,
} from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Col,
  Descriptions,
  Divider,
  Input,
  Modal,
  Radio,
  Row,
  Skeleton,
  Space,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import type {
  BidItemDto,
  BidRequestDto,
  DigitalContractDto,
  OrderDto,
} from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import { color } from "@/core/theme/tokens";
import { appMessage as message } from "@/core/theme/feedback";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import EmptyState from "@/features/shared/components/EmptyState";
import MapCanvas from "@/features/shared/components/MapCanvas";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { sanitizeHtml } from "@/features/shared/utils/sanitizeHtml";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { PAYMENT_PARTNERS, formatNpr } from "./constants";
import { normalizeRequestOrderList } from "./orderUtils";

interface ProformaInvoicePreview {
  subTotal?: number;
  taxAmount?: number;
  discountAmount?: number;
  totalAmount?: number;
}

export function BidComparisonView({ requestId }: { requestId: string }) {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const canAccept = hasPermission(userProfile, ["bid_request:update", "bid_request:list_all"]);

  const [loading, setLoading] = useState(true);
  const [bidRequest, setBidRequest] = useState<BidRequestDto | null>(null);
  const [order, setOrder] = useState<OrderDto | null>(null);
  const [bids, setBids] = useState<BidItemDto[]>([]);
  const [digitalContract, setDigitalContract] = useState<DigitalContractDto | null>(null);

  // Payment initiation modal after accepting a bid
  const [acceptTarget, setAcceptTarget] = useState<BidItemDto | null>(null);
  const [selectedPartner, setSelectedPartner] = useState<"CONNECT_IPS" | "NEPAL_PAY">("CONNECT_IPS");
  const [promoCode, setPromoCode] = useState("");
  const [validatingPromo, setValidatingPromo] = useState(false);
  const [promoDiscount, setPromoDiscount] = useState<number>(0);
  const [promoValidatedMsg, setPromoValidatedMsg] = useState<string | null>(null);
  const [proforma, setProforma] = useState<ProformaInvoicePreview | null>(null);
  const [paying, setPaying] = useState(false);

  // Digital Contract modal
  const [contractOpen, setContractOpen] = useState(false);
  const [acknowledging, setAcknowledging] = useState(false);

  // Cancel & Extend Expiry
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [extending, setExtending] = useState(false);

  const fetchData = useCallback(async () => {
    const [specRes, reqRes, bidsRes, dcByReqRes, dcGlobalRes] = await Promise.all([
      bffProxy<unknown>(`order/vehicle-specification/${requestId}`),
      bffProxy<BidRequestDto>(`order/bid-request/${requestId}`),
      bffProxy<unknown>("order/bids", { query: { page: 1, limit: 100 } }),
      bffProxy<unknown>(`order/digital-contract/${requestId}`),
      bffProxy<unknown>("order/digital-contract"),
    ]);

    let activeReq: BidRequestDto | null = null;
    if (reqRes.success && reqRes.data) {
      activeReq = reqRes.data;
    } else if (specRes.success && specRes.data && typeof specRes.data === "object") {
      const sp = specRes.data as Record<string, unknown>;
      const rows = normalizeRequestOrderList([sp.orderDetail ?? sp]);
      const matched = rows[0];
      if (matched) {
        activeReq = {
          bidRequestId: matched.bidRequestId || Number(requestId),
          orderId: matched.orderId,
          orderCode: matched.orderNumber !== "N/A" ? matched.orderNumber : matched.needNumber,
          vehicleSpecificationId: matched.vehicleSpecificationId || Number(requestId),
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
          status: matched.status as BidRequestDto["status"],
          expiresAt: matched.expiredAt ?? new Date().toISOString(),
          createdAt: matched.expiredAt ?? new Date().toISOString(),
        };
      }
    }

    if (!activeReq) {
      const listRes = await bffProxy<unknown>("order/requestandorder", {
        query: { page: 1, limit: 100 },
      });
      if (listRes.success && listRes.data) {
        const num = Number(requestId);
        const rows = normalizeRequestOrderList(listRes.data);
        const matched =
          rows.find(
            (r) =>
              r.bidRequestId === num ||
              r.orderId === num ||
              r.vehicleSpecificationId === num
          ) ?? null;
        if (matched) {
          activeReq = {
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
            status: matched.status as BidRequestDto["status"],
            expiresAt: matched.expiredAt ?? new Date().toISOString(),
            createdAt: matched.expiredAt ?? new Date().toISOString(),
          };
        }
      }
    }

    let fetchedOrder: OrderDto | null = null;
    if (activeReq?.orderId) {
      const ordRes = await bffProxy<OrderDto>(`order/${activeReq.orderId}`);
      if (ordRes.success && ordRes.data) fetchedOrder = ordRes.data;
    }

    const num = Number(requestId);
    const specBids = specRes.success
      ? unwrapList<BidItemDto>(specRes.data, ["bidRequests", "items", "bids", "data"])
      : [];
    const allBids =
      specBids.length > 0
        ? specBids
        : bidsRes.success
        ? unwrapList<BidItemDto>(bidsRes.data, ["items", "bids", "data"])
        : [];
    const matching = allBids.filter(
      (b) =>
        b.bidRequestId === (activeReq?.bidRequestId ?? num) ||
        (activeReq?.orderId ? b.orderId === activeReq.orderId : false)
    );
    const fetchedBids = specBids.length > 0 ? specBids : matching;

    const dcSource = dcByReqRes.success && dcByReqRes.data ? dcByReqRes.data : dcGlobalRes.data;
    const dcList = dcSource ? unwrapList<DigitalContractDto>(dcSource, ["items", "data"]) : [];
    const fetchedDc =
      dcList.length > 0
        ? dcList[0]
        : dcSource && !Array.isArray(dcSource) && typeof dcSource === "object" && "template" in dcSource
        ? (dcSource as DigitalContractDto)
        : null;

    return { activeReq, fetchedOrder, fetchedBids, fetchedDc };
  }, [requestId]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchData();
      setBidRequest(res.activeReq);
      setOrder(res.fetchedOrder);
      setBids(res.fetchedBids);
      setDigitalContract(res.fetchedDc);
    } finally {
      setLoading(false);
    }
  }, [fetchData]);

  useEffect(() => {
    let active = true;
    fetchData()
      .then((res) => {
        if (!active) return;
        setBidRequest(res.activeReq);
        setOrder(res.fetchedOrder);
        setBids(res.fetchedBids);
        setDigitalContract(res.fetchedDc);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchData]);

  const bestBidAmount = useMemo(() => {
    if (bids.length === 0) return null;
    return Math.min(...bids.map((b) => b.bidAmount));
  }, [bids]);

  const openAcceptModal = async (bid: BidItemDto) => {
    setAcceptTarget(bid);
    setPromoCode("");
    setPromoDiscount(0);
    setPromoValidatedMsg(null);
    setProforma(null);

    const invRes = await bffProxy<ProformaInvoicePreview>(
      `payment/proforma-invoice/${bid.bidRequestId || bid.bidId}`
    );
    if (invRes.success && invRes.data) {
      setProforma(invRes.data);
    }
  };

  const handleValidatePromo = async () => {
    if (!acceptTarget || !promoCode.trim()) return;
    setValidatingPromo(true);
    try {
      const res = await bffProxy<Record<string, unknown>>("promotion/validate-promo-code", {
        method: "POST",
        body: {
          promoCode: promoCode.trim(),
          amount: acceptTarget.bidAmount,
          bidRequestId: acceptTarget.bidRequestId || acceptTarget.bidId,
        },
      });
      if (res.success && res.data) {
        const discount = Number(
          res.data.discountAmount ?? res.data.discount ?? 0
        );
        setPromoDiscount(Number.isFinite(discount) ? discount : 0);
        setPromoValidatedMsg(
          discount > 0
            ? `Promo applied: -${formatNpr(discount)}`
            : "Promo code validated."
        );
        message.success("Promo code applied.");
      } else {
        setPromoDiscount(0);
        setPromoValidatedMsg(null);
        message.error(res.error?.message ?? "Invalid promo code.");
      }
    } finally {
      setValidatingPromo(false);
    }
  };

  const handleAcceptAndPay = async () => {
    if (!acceptTarget) return;
    setPaying(true);
    try {
      const targetId = acceptTarget.bidRequestId || acceptTarget.bidId;
      const acceptRes = await bffProxy(`order/accept-bid/v2/${targetId}`, {
        method: "POST",
        body: { bidId: acceptTarget.bidId, bidRequestId: targetId },
      });
      if (!acceptRes.success) {
        message.error(acceptRes.error?.message ?? "Failed to accept bid.");
        return;
      }

      const payableAmount = Math.max(
        0,
        (proforma?.totalAmount ?? acceptTarget.bidAmount) - promoDiscount
      );
      const payEndpoint =
        selectedPartner === "NEPAL_PAY" || promoCode.trim()
          ? "payment/v3"
          : "payment/v2";

      const payRes = await bffProxy<{ validationTraceId?: string }>(payEndpoint, {
        method: "POST",
        body: {
          paymentType: "TRANSACTION",
          partner: selectedPartner,
          amount: payableAmount,
          bidId: acceptTarget.bidId,
          bidRequestId: targetId,
          orderId: acceptTarget.orderId,
          promoCode: promoCode.trim() || undefined,
        },
      });

      if (payRes.success) {
        message.success(
          `Bid accepted & ${selectedPartner === "CONNECT_IPS" ? "ConnectIPS" : "NepalPay"} payment initiated (Trace: ${
            payRes.data?.validationTraceId ?? "TRACE-INIT"
          }).`
        );
        setAcceptTarget(null);
        setContractOpen(true);
        await loadData();
      } else {
        message.error(payRes.error?.message ?? "Payment initiation failed.");
      }
    } finally {
      setPaying(false);
    }
  };

  const handleAcknowledgeContract = async () => {
    setAcknowledging(true);
    try {
      const targetId = bidRequest?.bidRequestId || Number(requestId) || 1;
      const res = await bffProxy(`order/contract-acknowledge/v2/${targetId}`, {
        method: "PUT",
        body: { digitalContractId: digitalContract?.digitalContractId ?? 1 },
      });
      if (res.success) {
        message.success("Digital contract acknowledged.");
        setContractOpen(false);
      } else {
        message.error(res.error?.message ?? "Failed to acknowledge digital contract.");
      }
    } finally {
      setAcknowledging(false);
    }
  };

  const handleCancelRequest = async () => {
    if (!bidRequest) return;
    setCancelling(true);
    try {
      const targetSpecId =
        bidRequest.vehicleSpecificationId || bidRequest.bidRequestId || Number(requestId);
      const res = await bffProxy("order/bid-request/cancel", {
        method: "POST",
        body: {
          vehicleSpecificationId: targetSpecId,
          bidRequestId: bidRequest.bidRequestId,
          orderId: bidRequest.orderId,
        },
      });
      if (!res.success && bidRequest.orderId) {
        const fallback = await bffProxy(`order/cancel/${bidRequest.orderId}`, {
          method: "PUT",
          body: { status: "CANCELLED" },
        });
        if (!fallback.success) {
          message.error(fallback.error?.message ?? "Failed to cancel request.");
          return;
        }
      } else if (!res.success) {
        message.error(res.error?.message ?? "Failed to cancel request.");
        return;
      }

      message.success("Bid request cancelled.");
      setCancelOpen(false);
      router.push("/orders");
    } finally {
      setCancelling(false);
    }
  };

  const handleExtendExpiry = async () => {
    setExtending(true);
    try {
      const targetId =
        bidRequest?.vehicleSpecificationId || bidRequest?.bidRequestId || Number(requestId);
      const res = await bffProxy(`order/extend-expiry-time/${targetId}`, {
        method: "PUT",
        body: {},
      });
      if (res.success) {
        message.success("Request extended for 1 hour.");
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
        <Skeleton active paragraph={{ rows: 7 }} />
      </Card>
    );
  }

  if (!bidRequest && bids.length === 0) {
    return (
      <EmptyState
        title="Bid request not found"
        description={`No bid request record matched ID "${requestId}".`}
        actionLabel="Back to Requests & Bids"
        onAction={() => router.push("/orders")}
      />
    );
  }

  const columns: ColumnsType<BidItemDto> = [
    {
      title: "Carrier / Vehicle Owner",
      dataIndex: "vehicleOwnerName",
      render: (name: string, r) => (
        <div>
          <Typography.Text strong>{name}</Typography.Text>
          {r.driverName && (
            <div style={{ fontSize: 12, color: color.TEXT }}>Driver: {r.driverName}</div>
          )}
        </div>
      ),
    },
    {
      title: "Vehicle Number",
      dataIndex: "vehicleNumber",
      render: (num: string) => <Tag color="blue">{num}</Tag>,
    },
    {
      title: "Bid Fare",
      dataIndex: "bidAmount",
      sorter: (a, b) => a.bidAmount - b.bidAmount,
      render: (amt: number) => (
        <Space>
          <Typography.Text strong style={{ color: color.PRIMARY }}>
            {formatNpr(amt)}
          </Typography.Text>
          {bestBidAmount !== null && amt === bestBidAmount && (
            <Tag color="green">Lowest Bid</Tag>
          )}
        </Space>
      ),
    },
    {
      title: "vs Shipper Offer",
      key: "diff",
      render: (_, r) => {
        if (!bidRequest?.offerPrice) return "—";
        const delta = r.bidAmount - bidRequest.offerPrice;
        return (
          <Tag color={delta <= 0 ? "success" : "warning"}>
            {delta <= 0 ? `${formatNpr(Math.abs(delta))} below` : `+${formatNpr(delta)} above`}
          </Tag>
        );
      },
    },
    {
      title: "Remarks",
      dataIndex: "remarks",
      render: (v?: string) => v || "—",
    },
    {
      title: "Status",
      dataIndex: "status",
      render: (s: string) => <StatusTag status={s} />,
    },
    {
      title: "Action",
      key: "action",
      fixed: "right",
      render: (_, r) => (
        <Space>
          <Button
            size="small"
            onClick={() => router.push(`/orders/bid-details/${r.bidId}`)}
          >
            Details
          </Button>
          {canAccept && r.status === "PENDING" && (
            <Button
              size="small"
              type="primary"
              icon={<CreditCardOutlined />}
              onClick={() => void openAcceptModal(r)}
            >
              Accept & Pay
            </Button>
          )}
        </Space>
      ),
    },
  ];

  const finalPayable = acceptTarget
    ? Math.max(0, (proforma?.totalAmount ?? acceptTarget.bidAmount) - promoDiscount)
    : 0;

  return (
    <div>
      <PageHeader
        title={`Bid Comparison ${bidRequest ? `— ${bidRequest.orderCode}` : ""}`}
        subtitle={
          bidRequest
            ? `${bidRequest.pickupLocation} → ${bidRequest.deliveryLocation} • ${bidRequest.vehicleTypeName}`
            : "Compare carrier bids and initiate payment."
        }
        backHref="/orders"
        breadcrumbs={[
          { title: "Requests & Bids", href: "/orders" },
          { title: "Bid Comparison" },
        ]}
        extra={
          <Space wrap>
            <Button icon={<FileTextOutlined />} onClick={() => setContractOpen(true)}>
              Digital Contract
            </Button>
            <Button
              icon={<ClockCircleOutlined />}
              loading={extending}
              onClick={handleExtendExpiry}
            >
              Extend Expiry
            </Button>
            <Button danger onClick={() => setCancelOpen(true)}>
              Cancel Request
            </Button>
          </Space>
        }
      />

      {bidRequest && (
        <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
          <Col xs={24} lg={14}>
            <Card title="Route & Shipment Summary" style={{ borderRadius: 10, height: "100%" }}>
              <Descriptions bordered column={{ xs: 1, sm: 2 }} size="small">
                <Descriptions.Item label="Order Code">{bidRequest.orderCode}</Descriptions.Item>
                <Descriptions.Item label="Status">
                  <StatusTag status={bidRequest.status} />
                </Descriptions.Item>
                <Descriptions.Item label="Pickup">
                  {bidRequest.pickupLocation} ({bidRequest.pickupDate})
                </Descriptions.Item>
                <Descriptions.Item label="Delivery">
                  {bidRequest.deliveryLocation} ({bidRequest.deliveryDate})
                </Descriptions.Item>
                <Descriptions.Item label="Vehicle Type">
                  {bidRequest.vehicleTypeName}
                </Descriptions.Item>
                <Descriptions.Item label="Weight">
                  {bidRequest.weight} {bidRequest.unitName}
                </Descriptions.Item>
                <Descriptions.Item label="Shipper Offer">
                  <Typography.Text strong>{formatNpr(bidRequest.offerPrice)}</Typography.Text>
                </Descriptions.Item>
                <Descriptions.Item label="Expires At">
                  {new Date(bidRequest.expiresAt).toLocaleString()}
                </Descriptions.Item>
              </Descriptions>
            </Card>
          </Col>
          <Col xs={24} lg={10}>
            <Card title="Route Map" style={{ borderRadius: 10, height: "100%" }}>
              <MapCanvas
                center={
                  order
                    ? {
                        lat: (order.pickup.lat + order.delivery.lat) / 2,
                        lng: (order.pickup.lng + order.delivery.lng) / 2,
                      }
                    : { lat: 27.5, lng: 85.0 }
                }
                zoom={7}
                height={220}
                markers={
                  order
                    ? [
                        {
                          id: "p",
                          lat: order.pickup.lat,
                          lng: order.pickup.lng,
                          title: "Pickup",
                          color: color.SUCCESS,
                        },
                        {
                          id: "d",
                          lat: order.delivery.lat,
                          lng: order.delivery.lng,
                          title: "Delivery",
                          color: color.PRIMARY,
                        },
                      ]
                    : []
                }
                routePoints={
                  order
                    ? [
                        { lat: order.pickup.lat, lng: order.pickup.lng },
                        { lat: order.delivery.lat, lng: order.delivery.lng },
                      ]
                    : []
                }
              />
            </Card>
          </Col>
        </Row>
      )}

      <DataTable<BidItemDto>
        rowKey="bidId"
        columns={columns}
        dataSource={bids}
        loading={loading}
        onRefresh={loadData}
      />

      {/* Accept Bid + ConnectIPS / NepalPay Payment Initiation Modal */}
      <Modal
        open={Boolean(acceptTarget)}
        title="Accept Bid & Initiate Payment"
        onCancel={() => setAcceptTarget(null)}
        onOk={handleAcceptAndPay}
        okText="Confirm Accept & Pay"
        confirmLoading={paying}
        width={600}
      >
        {acceptTarget && (
          <Space direction="vertical" size={14} style={{ width: "100%" }}>
            <Alert
              type="info"
              showIcon
              message={`Accepting bid from ${acceptTarget.vehicleOwnerName} (${acceptTarget.vehicleNumber})`}
              description={`Freight Fare: ${formatNpr(acceptTarget.bidAmount)}`}
            />

            <div>
              <Typography.Text strong style={{ display: "block", marginBottom: 8 }}>
                Select Payment Partner
              </Typography.Text>
              <Radio.Group
                value={selectedPartner}
                onChange={(e) => setSelectedPartner(e.target.value)}
                style={{ width: "100%" }}
              >
                <Row gutter={12}>
                  {PAYMENT_PARTNERS.map((p) => (
                    <Col xs={24} sm={12} key={p.key}>
                      <Card
                        size="small"
                        hoverable
                        onClick={() => setSelectedPartner(p.key)}
                        style={{
                          borderColor:
                            selectedPartner === p.key ? color.PRIMARY : color.BORDER_GREY,
                          backgroundColor:
                            selectedPartner === p.key ? "#FFF7F3" : color.WHITE,
                        }}
                      >
                        <Radio value={p.key}>
                          <Space>
                            <img
                              src={p.logo}
                              alt={p.name}
                              style={{ height: 24, objectFit: "contain" }}
                            />
                            <Typography.Text strong>{p.name}</Typography.Text>
                          </Space>
                        </Radio>
                        <div style={{ fontSize: 12, color: color.TEXT, marginTop: 4 }}>
                          {p.description}
                        </div>
                      </Card>
                    </Col>
                  ))}
                </Row>
              </Radio.Group>
            </div>

            <div>
              <Typography.Text strong style={{ display: "block", marginBottom: 4 }}>
                Promo Code (Optional)
              </Typography.Text>
              <Space.Compact style={{ width: "100%" }}>
                <Input
                  prefix={<TagOutlined />}
                  placeholder="e.g., DASHAIN20 or BIRGUNJ1500"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value)}
                />
                <Button
                  loading={validatingPromo}
                  disabled={!promoCode.trim()}
                  onClick={handleValidatePromo}
                >
                  Apply
                </Button>
              </Space.Compact>
              {promoValidatedMsg && (
                <Typography.Text type="success" style={{ fontSize: 12 }}>
                  {promoValidatedMsg}
                </Typography.Text>
              )}
            </div>

            <Divider style={{ margin: "8px 0" }} />
            {proforma?.taxAmount !== undefined && (
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                <Typography.Text type="secondary">Tax / VAT</Typography.Text>
                <Typography.Text>{formatNpr(proforma.taxAmount)}</Typography.Text>
              </div>
            )}
            {promoDiscount > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                <Typography.Text type="secondary">Promo Discount</Typography.Text>
                <Typography.Text type="success">-{formatNpr(promoDiscount)}</Typography.Text>
              </div>
            )}
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <Typography.Text>Total Payable</Typography.Text>
              <Typography.Text strong style={{ fontSize: 16, color: color.PRIMARY }}>
                {formatNpr(finalPayable)}
              </Typography.Text>
            </div>
          </Space>
        )}
      </Modal>

      {/* Digital Contract Modal */}
      <Modal
        open={contractOpen}
        title={digitalContract?.title ?? "Digital Freight Carriage Agreement"}
        onCancel={() => setContractOpen(false)}
        footer={[
          <Button key="close" onClick={() => setContractOpen(false)}>
            Close
          </Button>,
          <Button
            key="ack"
            type="primary"
            icon={<CheckCircleOutlined />}
            loading={acknowledging}
            onClick={handleAcknowledgeContract}
          >
            Acknowledge
          </Button>,
        ]}
        width={700}
      >
        {digitalContract ? (
          <div
            style={{
              maxHeight: "50vh",
              overflowY: "auto",
              padding: 12,
              border: `1px solid ${color.BORDER_GREY}`,
              borderRadius: 8,
            }}
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(digitalContract.template) }}
          />
        ) : (
          <Typography.Text type="secondary">
            Standard LODBOD Freight Carriage Terms apply.
          </Typography.Text>
        )}
      </Modal>

      <ConfirmModal
        open={cancelOpen}
        title="Cancel Bid Request?"
        description="Cancelling this bid request will notify any carriers who submitted bids."
        confirmText="Yes, Cancel Request"
        danger
        loading={cancelling}
        onConfirm={handleCancelRequest}
        onCancel={() => setCancelOpen(false)}
      />
    </div>
  );
}

export default BidComparisonView;
