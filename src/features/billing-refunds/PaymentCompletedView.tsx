"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircleFilled,
  ClockCircleFilled,
  CloseCircleFilled,
  ReloadOutlined,
} from "@ant-design/icons";
import { Button, Card, Descriptions, Result, Skeleton, Space, Typography } from "antd";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { getRealtimeClient } from "@/core/adapters/realtime/realtimeClient";
import type { WsInfoPayload } from "@/core/contracts/realtime";
import { useAppStore } from "@/core/store/useAppStore";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffFetch, bffProxy } from "@/features/shared/utils/bffClient";
import { formatDateTime } from "@/features/shared/utils/dataUtils";

interface PaymentValidationResult {
  validationTraceId?: string;
  txnId?: string;
  status: "COMPLETED" | "SUCCESS" | "PENDING" | "FAILED" | "PARSED";
  amount?: number;
  partner?: string;
  verifiedAt?: string;
  message?: string;
}

export function PaymentCompletedView({
  context,
}: {
  context: "subscription" | "point" | "transaction";
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const runtimeConfig = useAppStore((s) => s.runtimeConfig);

  const txnId = searchParams.get("TXNID");
  const validationTraceId = searchParams.get("validationTraceId");

  const [loading, setLoading] = useState(() => Boolean(txnId || validationTraceId));
  const [details, setDetails] = useState<PaymentValidationResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(() =>
    !txnId && !validationTraceId
      ? "Transaction ID or Validation Trace ID is missing."
      : null
  );

  const runVerification = useCallback(async () => {
    if (!txnId && !validationTraceId) {
      return;
    }
    try {
      const res = await bffProxy<PaymentValidationResult>("payment/creditor/validation", {
        query: {
          TXNID: txnId ?? undefined,
          validationTraceId: validationTraceId ?? undefined,
        },
      });
      if (res.success && res.data) {
        setDetails(res.data);
        setErrorMsg(null);
      } else {
        setErrorMsg(res.error?.message ?? "Unable to verify payment status.");
      }
    } catch {
      setErrorMsg("Unexpected network error during payment verification.");
    }
    setLoading(false);
  }, [txnId, validationTraceId]);

  useEffect(() => {
    if (!txnId && !validationTraceId) return;
    let active = true;
    void bffProxy<PaymentValidationResult>("payment/creditor/validation", {
      query: {
        TXNID: txnId ?? undefined,
        validationTraceId: validationTraceId ?? undefined,
      },
    })
      .then((res) => {
        if (!active) return;
        if (res.success && res.data) {
          setDetails(res.data);
          setErrorMsg(null);
        } else {
          setErrorMsg(res.error?.message ?? "Unable to verify payment status.");
        }
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setErrorMsg("Unexpected network error during payment verification.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [txnId, validationTraceId]);

  const verifyPayment = () => {
    setLoading(true);
    void runVerification();
  };

  useEffect(() => {
    const trace = validationTraceId ?? txnId;
    if (!trace) return;
    let active = true;
    let releaseConnection: (() => void) | null = null;
    const client = getRealtimeClient(runtimeConfig.backendDriver);

    const unsub = client.subscribe("payment.status", (evt) => {
      if (evt.validationTraceId === trace) {
        setDetails((prev) => ({
          ...(prev ?? {}),
          validationTraceId: evt.validationTraceId,
          status: evt.status,
          message: evt.message,
        }));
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
  }, [validationTraceId, txnId, runtimeConfig.backendDriver]);

  const handleReturn = () => {
    if (context === "point" || pathname.includes("point")) {
      router.replace("/point-report");
    } else if (context === "subscription" || pathname.includes("vehicle")) {
      router.replace("/subscriptions");
    } else {
      router.replace("/orders");
    }
  };

  const normalizedStatus = details?.status?.toUpperCase() ?? "";
  const isSuccess = normalizedStatus === "COMPLETED" || normalizedStatus === "SUCCESS";
  const isPending = normalizedStatus === "PENDING" || normalizedStatus === "PARSED";

  return (
    <div>
      <PageHeader
        title="Payment Information"
        subtitle="Check and verify the status of your LODBOD payment"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Payment Verification" },
        ]}
      />

      <Card style={{ borderRadius: 12, minHeight: 360 }}>
        {loading ? (
          <Skeleton active paragraph={{ rows: 6 }} />
        ) : errorMsg || (!txnId && !validationTraceId) ? (
          <Result
            status="warning"
            title="Invalid Payment Reference"
            subTitle={errorMsg ?? "Missing transaction reference."}
            extra={
              <Button type="primary" onClick={handleReturn}>
                Go Back
              </Button>
            }
          />
        ) : isSuccess ? (
          <Result
            icon={<CheckCircleFilled style={{ color: "#1a9c46" }} />}
            title="Payment Completed Successfully"
            subTitle={`Reference: ${details?.validationTraceId ?? details?.txnId ?? txnId ?? validationTraceId}`}
            extra={[
              <Button key="done" type="primary" onClick={handleReturn}>
                Continue
              </Button>,
            ]}
          >
            <Descriptions bordered column={{ xs: 1, sm: 2 }} size="small">
              <Descriptions.Item label="Trace / TXN ID">
                {details?.validationTraceId ?? details?.txnId ?? validationTraceId ?? txnId}
              </Descriptions.Item>
              <Descriptions.Item label="Partner">
                {details?.partner ?? (txnId ? "CONNECT_IPS" : "NEPAL_PAY")}
              </Descriptions.Item>
              <Descriptions.Item label="Amount">
                <Typography.Text strong>
                  NPR {(details?.amount ?? 0).toLocaleString()}
                </Typography.Text>
              </Descriptions.Item>
              <Descriptions.Item label="Status">
                <StatusTag status={details?.status} />
              </Descriptions.Item>
              <Descriptions.Item label="Verified At" span={{ xs: 1, sm: 2 }}>
                {formatDateTime(details?.verifiedAt)}
              </Descriptions.Item>
            </Descriptions>
          </Result>
        ) : isPending ? (
          <Result
            icon={<ClockCircleFilled style={{ color: "#ffb530" }} />}
            title="Payment Verification Pending"
            subTitle="Your payment is still awaiting bank confirmation."
            extra={
              <Space>
                <Button icon={<ReloadOutlined />} onClick={() => void verifyPayment()}>
                  Refresh Status
                </Button>
                <Button onClick={handleReturn}>Return</Button>
              </Space>
            }
          />
        ) : (
          <Result
            icon={<CloseCircleFilled style={{ color: "#dd283d" }} />}
            title="Payment Failed"
            subTitle={details?.message ?? "The payment gateway reported a failure."}
            extra={
              <Space>
                <Button icon={<ReloadOutlined />} onClick={() => void verifyPayment()}>
                  Retry Verification
                </Button>
                <Button type="primary" onClick={handleReturn}>
                  Return
                </Button>
              </Space>
            }
          />
        )}
      </Card>
    </div>
  );
}

export default PaymentCompletedView;
