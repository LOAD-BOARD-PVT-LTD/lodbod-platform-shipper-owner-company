"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  CheckOutlined,
  CreditCardOutlined,
  ExclamationCircleOutlined } from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Col,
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
import { useRouter } from "next/navigation";
import { getRealtimeClient } from "@/core/adapters/realtime/realtimeClient";
import type { SubscriptionPlanDto, VehicleDto } from "@/core/contracts/domain";
import type { WsInfoPayload } from "@/core/contracts/realtime";
import { useAppStore } from "@/core/store/useAppStore";
import { color, planStyles } from "@/core/theme/tokens";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffFetch, bffProxy } from "@/features/shared/utils/bffClient";
import { normalizeVehicle } from "@/features/fleet/api/fleetNormalizers";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { normalizeSubscriptionPlan } from "./billingNormalizers";
import { appMessage as message } from "@/core/theme/feedback";

export function VehicleSubscriptionPlanView({ vehicleId }: { vehicleId: string }) {
  const router = useRouter();
  const runtimeConfig = useAppStore((s) => s.runtimeConfig);

  const [vehicle, setVehicle] = useState<VehicleDto | null>(null);
  const [plans, setPlans] = useState<SubscriptionPlanDto[]>([]);
  const [selectedDurations, setSelectedDurations] = useState<Record<number, number>>({});
  const [loading, setLoading] = useState(true);

  const [checkoutPlan, setCheckoutPlan] = useState<{
    plan: SubscriptionPlanDto;
    priceRow: SubscriptionPlanDto["prices"][number];
  } | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<"CONNECT_IPS" | "NEPAL_PAY">("CONNECT_IPS");
  const [checkoutState, setCheckoutState] = useState<
    "IDLE" | "WAITING_GATEWAY" | "COMPLETED" | "FAILED"
  >("IDLE");
  const [traceId, setTraceId] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string>("");

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [vehRes, plansRes] = await Promise.all([
          bffProxy<unknown>(`vehicle/get-vehicle/${vehicleId}`),
          bffProxy<unknown>("subscription/subscription-plans"),
        ]);
        if (vehRes.success && vehRes.data) {
          setVehicle(normalizeVehicle(vehRes.data));
        }
        if (plansRes.success && plansRes.data) {
          const list = unwrapList<unknown>(plansRes.data, ["plans", "items", "data"]).map(
            normalizeSubscriptionPlan
          );
          setPlans(list);
          const defaults: Record<number, number> = {};
          for (const p of list) {
            if (p.prices?.[0]) {
              defaults[p.planId] = p.prices[0].planPriceId;
            }
          }
          setSelectedDurations(defaults);
        }
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [vehicleId]);

  useEffect(() => {
    if (!traceId) return;
    let active = true;
    let releaseConnection: (() => void) | null = null;
    const client = getRealtimeClient(runtimeConfig.backendDriver);

    const unsub = client.subscribe("payment.status", (evt) => {
      if (evt.validationTraceId !== traceId) return;
      if (evt.status === "COMPLETED") {
        setCheckoutState("COMPLETED");
        setStatusNote(evt.message ?? "Payment verified via realtime gateway.");
        router.push(
          `/vehicle/subscription-plan/payment-completed?validationTraceId=${encodeURIComponent(
            traceId
          )}`
        );
      } else if (evt.status === "FAILED") {
        setCheckoutState("FAILED");
        setStatusNote(evt.message ?? "Payment declined by gateway.");
      }
    });

    const setupRealtime = async () => {
      try {
        const wsRes = await bffFetch<WsInfoPayload>("ws-info");
        if (!active) return;
        const wsUrl = wsRes.success && wsRes.data ? wsRes.data.wsUrl : "";
        const ticket = wsRes.success && wsRes.data ? wsRes.data.ticket : "";
        releaseConnection = client.acquire(wsUrl, ticket);
      } catch {
        if (!active) return;
        releaseConnection = client.acquire("", "");
      }
    };
    void setupRealtime();

    return () => {
      active = false;
      unsub();
      releaseConnection?.();
      releaseConnection = null;
    };
  }, [traceId, runtimeConfig.backendDriver, router]);

  const initiateCheckout = async () => {
    if (!checkoutPlan) return;
    setCheckoutState("WAITING_GATEWAY");
    setStatusNote("Connecting to payment gateway...");
    try {
      const subtotal = checkoutPlan.priceRow.price;
      const vat = checkoutPlan.priceRow.taxable
        ? Math.round((subtotal * checkoutPlan.priceRow.VATRate) / 100)
        : 0;
      const res = await bffProxy<{
        validationTraceId?: string;
        redirectUrl?: string;
      }>("payment/initiate-payment", {
        method: "POST",
        body: {
          paymentType: "SUBSCRIPTION",
          partner: paymentMethod,
          vehicleId: Number(vehicleId),
          planId: checkoutPlan.plan.planId,
          planPriceId: checkoutPlan.priceRow.planPriceId,
          amount: subtotal,
          taxAmount: vat,
          totalAmount: subtotal + vat,
        },
      });
      if (res.success && res.data) {
        const nextTrace = res.data.validationTraceId ?? `TRACE-${Date.now()}`;
        setTraceId(nextTrace);
        setStatusNote(
          `Awaiting ${paymentMethod === "CONNECT_IPS" ? "ConnectIPS" : "NepalPay"} confirmation (Trace: ${nextTrace}).`
        );
      } else {
        setCheckoutState("FAILED");
        setStatusNote(res.error?.message ?? "Unable to initiate payment.");
      }
    } catch {
      setCheckoutState("FAILED");
      setStatusNote("Network error initiating payment.");
    }
  };

  const handleCancelSubscription = async () => {
    setCancelling(true);
    try {
      const res = await bffProxy(`subscription/cancel-subscription/${vehicleId}`, {
        method: "PUT",
        body: { reason: cancelReason || "Requested by vehicle owner" },
      });
      if (res.success) {
        message.success("Subscription cancellation submitted.");
        setCancelOpen(false);
        setCancelReason("");
      } else {
        message.error(res.error?.message ?? "Cancellation failed.");
      }
    } finally {
      setCancelling(false);
    }
  };

  const vatSummary = useMemo(() => {
    if (!checkoutPlan) return { subtotal: 0, vat: 0, total: 0 };
    const subtotal = checkoutPlan.priceRow.price;
    const vat = checkoutPlan.priceRow.taxable
      ? Math.round((subtotal * checkoutPlan.priceRow.VATRate) / 100)
      : 0;
    return { subtotal, vat, total: subtotal + vat };
  }, [checkoutPlan]);

  return (
    <div>
      <PageHeader
        title={`Subscription Plan — ${vehicle?.vehicleNumber ?? `Vehicle #${vehicleId}`}`}
        subtitle="Select a subscription tier and complete payment via ConnectIPS or NepalPay"
        showBack
        backHref="/subscriptions"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Subscriptions", href: "/subscriptions" },
          { title: vehicle?.vehicleNumber ?? `#${vehicleId}` },
        ]}
        extra={
          vehicle?.subscriptionPlanName?.toLowerCase() !== "basic" && (
            <Button
              danger
              icon={<ExclamationCircleOutlined />}
              onClick={() => setCancelOpen(true)}
            >
              Cancel Plan
            </Button>
          )
        }
      />

      <Alert
        type="warning"
        showIcon
        style={{ marginBottom: 20 }}
        message="All displayed prices are VAT exclusive. 13% VAT is calculated during checkout."
      />

      {loading ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : (
        <Row gutter={[20, 20]}>
          {plans.map((plan) => {
            const isCurrent =
              vehicle?.subscriptionPlanName?.toLowerCase() === plan.planName.toLowerCase();
            const style = planStyles[plan.tier] ?? planStyles.basic;
            const selectedPrice =
              plan.prices.find((p) => p.planPriceId === selectedDurations[plan.planId]) ??
              plan.prices[0];
            return (
              <Col xs={24} md={12} key={plan.planId}>
                <Card
                  style={{
                    backgroundColor: style.color,
                    borderRadius: 12,
                    borderColor: isCurrent ? color.PRIMARY : "#E9EAEB",
                    height: "100%",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginBottom: 12,
                    }}
                  >
                    <div>
                      <div style={{ color: "#FFB800", fontSize: 18 }}>{style.icon}</div>
                      <Typography.Title level={4} style={{ margin: 0 }}>
                        {plan.planName}
                      </Typography.Title>
                    </div>
                    {isCurrent && <Tag color="success">Current Plan</Tag>}
                  </div>

                  <Typography.Paragraph style={{ color: "#475467", minHeight: 40 }}>
                    {plan.description}
                  </Typography.Paragraph>

                  {plan.prices.length > 0 && (
                    <Space wrap style={{ marginBottom: 14 }}>
                      {plan.prices.map((pr) => (
                        <Button
                          key={pr.planPriceId}
                          size="small"
                          type={
                            selectedPrice?.planPriceId === pr.planPriceId
                              ? "primary"
                              : "default"
                          }
                          onClick={() =>
                            setSelectedDurations((prev) => ({
                              ...prev,
                              [plan.planId]: pr.planPriceId,
                            }))
                          }
                        >
                          {pr.duration}
                        </Button>
                      ))}
                    </Space>
                  )}

                  {selectedPrice && (
                    <div style={{ marginBottom: 16 }}>
                      <span style={{ fontSize: 24, fontWeight: 700, color: color.TEXT_COLOR }}>
                        NPR {selectedPrice.price.toLocaleString()}
                      </span>
                      <span style={{ color: "#606a71", marginLeft: 6 }}>
                        / {selectedPrice.duration}
                      </span>
                      <div style={{ fontSize: 12, color: "#606a71" }}>
                        {selectedPrice.gracePeriod} days grace period • {selectedPrice.VATRate}% VAT
                      </div>
                    </div>
                  )}

                  <Divider style={{ margin: "12px 0" }} />

                  <Space direction="vertical" size={6} style={{ width: "100%", marginBottom: 16 }}>
                    {plan.features.map((feat) => (
                      <div key={feat} style={{ display: "flex", gap: 8, fontSize: 13 }}>
                        <CheckOutlined style={{ color: color.SUCCESS }} />
                        <span>{feat}</span>
                      </div>
                    ))}
                  </Space>

                  <Button
                    type="primary"
                    block
                    icon={<CreditCardOutlined />}
                    disabled={!selectedPrice}
                    onClick={() => {
                      if (!selectedPrice) return;
                      setCheckoutState("IDLE");
                      setTraceId(null);
                      setStatusNote("");
                      setCheckoutPlan({ plan, priceRow: selectedPrice });
                    }}
                  >
                    {isCurrent ? "Renew / Upgrade Plan" : `Select ${plan.planName}`}
                  </Button>
                </Card>
              </Col>
            );
          })}
        </Row>
      )}

      <Modal
        open={Boolean(checkoutPlan)}
        title="Subscription Payment Checkout"
        onCancel={() => {
          setCheckoutPlan(null);
          setTraceId(null);
        }}
        footer={
          checkoutState === "WAITING_GATEWAY" ? (
            <Space>
              <Button
                onClick={() => {
                  setCheckoutPlan(null);
                  setTraceId(null);
                }}
              >
                Close
              </Button>
              <Button
                type="primary"
                onClick={() =>
                  router.push(
                    `/vehicle/subscription-plan/payment-completed?validationTraceId=${encodeURIComponent(
                      traceId ?? "TRACE-2026-1001"
                    )}`
                  )
                }
              >
                Verify Payment Status
              </Button>
            </Space>
          ) : (
            <Space>
              <Button onClick={() => setCheckoutPlan(null)}>Cancel</Button>
              <Button type="primary" onClick={() => void initiateCheckout()}>
                Proceed to {paymentMethod === "CONNECT_IPS" ? "ConnectIPS" : "NepalPay"}
              </Button>
            </Space>
          )
        }
      >
        {checkoutPlan && (
          <Space direction="vertical" size={14} style={{ width: "100%" }}>
            <Card size="small" style={{ backgroundColor: "#F7F8F9" }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span>Plan ({checkoutPlan.plan.planName})</span>
                <strong>NPR {vatSummary.subtotal.toLocaleString()}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span>VAT ({checkoutPlan.priceRow.VATRate}%)</span>
                <strong>NPR {vatSummary.vat.toLocaleString()}</strong>
              </div>
              <Divider style={{ margin: "8px 0" }} />
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 16 }}>
                <strong>Total Payable</strong>
                <strong style={{ color: color.PRIMARY }}>
                  NPR {vatSummary.total.toLocaleString()}
                </strong>
              </div>
            </Card>

            <div>
              <Typography.Text strong>Select Payment Partner</Typography.Text>
              <div style={{ marginTop: 8 }}>
                <Radio.Group
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                >
                  <Radio.Button value="CONNECT_IPS">ConnectIPS</Radio.Button>
                  <Radio.Button value="NEPAL_PAY">NepalPay</Radio.Button>
                </Radio.Group>
              </div>
            </div>

            {statusNote && (
              <Alert
                type={checkoutState === "FAILED" ? "error" : "info"}
                showIcon
                message={statusNote}
              />
            )}
          </Space>
        )}
      </Modal>

      <ConfirmModal
        open={cancelOpen}
        title="Cancel Vehicle Subscription"
        description={
          <Space direction="vertical" style={{ width: "100%" }}>
            <span>
              Cancelling will revert this vehicle to the Basic tier per LODBOD cancellation
              policy.
            </span>
            <Input.TextArea
              rows={3}
              placeholder="Reason for cancellation (optional)"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
            />
          </Space>
        }
        confirmText="Confirm Cancellation"
        danger
        loading={cancelling}
        onConfirm={() => void handleCancelSubscription()}
        onCancel={() => setCancelOpen(false)}
      />
    </div>
  );
}

export default VehicleSubscriptionPlanView;
