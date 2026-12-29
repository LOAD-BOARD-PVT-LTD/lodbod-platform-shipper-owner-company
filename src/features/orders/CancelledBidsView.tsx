"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { DollarOutlined } from "@ant-design/icons";
import { Alert, Button, Form, InputNumber, Modal, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { appMessage as message } from "@/core/theme/feedback";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { extractListTotal, normalizeRequestOrderList } from "./orderUtils";

interface CancelledBidRow {
  rowKey: string;
  bidId: number;
  bidRequestId: number;
  vehicleSpecificationId: number;
  orderId: number;
  orderNumber: string;
  requestNumber: string;
  pickup: string;
  drop: string;
  weightLabel: string;
  vehicleId: number;
  vehicleNumber: string;
  vehicleOwnerName: string;
  bidAmount: number;
  status: string;
}

function normalizeCancelledRow(raw: unknown, idx: number): CancelledBidRow {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const req = normalizeRequestOrderList([raw])[0];
  const bidId = Number(o.bidId ?? o.bid_id ?? o.id ?? idx + 1);
  return {
    rowKey: `cancel-${bidId}-${req.rowKey}-${idx}`,
    bidId,
    bidRequestId: req.bidRequestId || Number(o.bidRequestId ?? o.bid_request_id ?? 0),
    vehicleSpecificationId:
      req.vehicleSpecificationId || Number(o.vehicleSpecificationId ?? 0),
    orderId: req.orderId || Number(o.orderId ?? o.order_id ?? 0),
    orderNumber:
      req.orderNumber !== "N/A"
        ? req.orderNumber
        : req.needNumber !== "N/A"
        ? req.needNumber
        : `#${req.orderId || bidId}`,
    requestNumber: req.requestNumber,
    pickup: req.pickup,
    drop: req.drop,
    weightLabel: req.weightLabel,
    vehicleId: Number(o.vehicleId ?? o.vehicle_id ?? 0),
    vehicleNumber: String(o.vehicleNumber ?? o.vehicle_number ?? "—"),
    vehicleOwnerName: String(
      o.vehicleOwnerName ?? o.vehicle_owner_name ?? req.createdBy ?? "—"
    ),
    bidAmount: Number(o.bidAmount ?? o.bid_amount ?? req.bestBidPrice ?? 0),
    status: String(o.status ?? req.status ?? "CANCELLED"),
  };
}

export function CancelledBidsView() {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [bids, setBids] = useState<CancelledBidRow[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [rebidTarget, setRebidTarget] = useState<CancelledBidRow | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form] = Form.useForm();

  const fetchCancelled = useCallback(async () => {
    try {
      const cancelRes = await bffProxy<unknown>("order/paid-bid/cancel/v2", {
        query: { page, limit: pageSize },
      });
      const cancelledList = cancelRes.success
        ? unwrapList<unknown>(cancelRes.data, [
            "paidBidCancelledByVehicleOwner",
            "items",
            "bids",
            "data",
          ])
        : [];

      if (cancelledList.length > 0) {
        const normalized = cancelledList.map(normalizeCancelledRow);
        return {
          rows: normalized,
          total: cancelRes.meta?.total ?? extractListTotal(cancelRes.data, normalized.length),
          errorMsg: null,
        };
      }

      const allBidsRes = await bffProxy<unknown>("order/bids", {
        query: { page, limit: pageSize },
      });
      if (!cancelRes.success && !allBidsRes.success) {
        return {
          rows: [] as CancelledBidRow[],
          total: 0,
          errorMsg:
            cancelRes.error?.message ??
            allBidsRes.error?.message ??
            "Failed to load cancelled bids.",
        };
      }
      const allList = allBidsRes.success
        ? unwrapList<unknown>(allBidsRes.data, ["items", "bids", "data"])
        : [];
      const filteredCancelled = allList
        .map(normalizeCancelledRow)
        .filter((b) => b.status.toUpperCase() === "CANCELLED");
      return {
        rows: filteredCancelled,
        total: filteredCancelled.length,
        errorMsg: null,
      };
    } catch (err) {
      return {
        rows: [] as CancelledBidRow[],
        total: 0,
        errorMsg: err instanceof Error ? err.message : "Failed to load cancelled bids.",
      };
    }
  }, [page, pageSize]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchCancelled();
      setErrorMsg(res.errorMsg);
      if (res.errorMsg) message.error(res.errorMsg);
      setBids(res.rows);
      setTotal(res.total);
    } finally {
      setLoading(false);
    }
  }, [fetchCancelled]);

  useEffect(() => {
    let active = true;
    fetchCancelled()
      .then((res) => {
        if (!active) return;
        setErrorMsg(res.errorMsg);
        if (res.errorMsg) message.error(res.errorMsg);
        setBids(res.rows);
        setTotal(res.total);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchCancelled]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return bids;
    return bids.filter(
      (b) =>
        b.orderNumber.toLowerCase().includes(q) ||
        b.requestNumber.toLowerCase().includes(q) ||
        b.pickup.toLowerCase().includes(q) ||
        b.drop.toLowerCase().includes(q)
    );
  }, [bids, search]);

  const handleSubmitFixedRate = async (values: { fixedRate: number }) => {
    if (!rebidTarget) return;
    setSubmitting(true);
    try {
      const res = await bffProxy("order/paid-bid/cancel", {
        method: "PUT",
        body: {
          vehicleSpecificationId:
            rebidTarget.vehicleSpecificationId || rebidTarget.bidRequestId,
          bidRequestId: rebidTarget.bidRequestId,
          orderId: rebidTarget.orderId,
          fixedRate: values.fixedRate,
        },
      });
      if (res.success) {
        message.success("Fixed rate added successfully.");
        setRebidTarget(null);
        form.resetFields();
        await loadData();
      } else {
        message.error(res.error?.message ?? "Failed to add fixed rate.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Exact 6 live columns matching ListOrderBids.tsx
  const columns: ColumnsType<CancelledBidRow> = [
    {
      title: "Order Number",
      dataIndex: "orderNumber",
      render: (v: string) => <Typography.Text strong>{v}</Typography.Text>,
    },
    {
      title: "Request Number",
      dataIndex: "requestNumber",
    },
    {
      title: "Pickup",
      dataIndex: "pickup",
    },
    {
      title: "Drop",
      dataIndex: "drop",
    },
    {
      title: "Weight",
      dataIndex: "weightLabel",
    },
    {
      title: "Action",
      key: "action",
      fixed: "right",
      render: (_, r) => (
        <Button
          type="primary"
          size="small"
          icon={<DollarOutlined />}
          onClick={() => {
            setRebidTarget(r);
            form.setFieldsValue({ fixedRate: r.bidAmount || undefined });
          }}
        >
          Add Fixed Rate
        </Button>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Cancelled Bids"
        subtitle="Manage paid bids cancelled by vehicle owners and assign a fixed rate."
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Cancelled Bids" }]}
      />

      {errorMsg && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message="Unable to load cancelled bids"
          description={errorMsg}
          action={
            <Button size="small" onClick={() => void loadData()}>
              Retry
            </Button>
          }
        />
      )}

      <DataTable<CancelledBidRow>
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
        searchPlaceholder="Search order no., request no., pickup, drop..."
        onRefresh={loadData}
      />

      <Modal
        open={Boolean(rebidTarget)}
        title="Add Fixed Rate"
        onCancel={() => setRebidTarget(null)}
        onOk={() => form.submit()}
        okText="Submit"
        confirmLoading={submitting}
      >
        <Form form={form} layout="vertical" onFinish={handleSubmitFixedRate}>
          <Form.Item
            name="fixedRate"
            label="Fixed Rate"
            rules={[
              { required: true, message: "Please input the fixed rate!" },
              {
                validator: (_, val) =>
                  val && Number(val) > 0
                    ? Promise.resolve()
                    : Promise.reject(new Error("Fixed rate must be greater than 0!")),
              },
            ]}
          >
            <InputNumber style={{ width: "100%" }} min={1} step={500} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}

export default CancelledBidsView;
