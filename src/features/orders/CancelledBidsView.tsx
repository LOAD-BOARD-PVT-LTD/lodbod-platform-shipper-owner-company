"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  DollarOutlined } from "@ant-design/icons";
import { Button,
  Form,
  InputNumber,
  Modal,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "@/features/users-roles/utils";
import { normalizeRequestOrderList } from "./orderUtils";
import { appMessage as message } from "@/core/theme/feedback";

interface CancelledBidRow {
  rowKey: string;
  bidId: number;
  bidRequestId: number;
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
  const [bids, setBids] = useState<CancelledBidRow[]>([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [rebidTarget, setRebidTarget] = useState<CancelledBidRow | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form] = Form.useForm();

  const fetchCancelled = useCallback(async () => {
    const [cancelRes, allBidsRes] = await Promise.all([
      bffProxy<unknown>("order/paid-bid/cancel", { query: { page: 1, limit: 100 } }),
      bffProxy<unknown>("order/bids", { query: { page: 1, limit: 100 } }),
    ]);
    const cancelledList = cancelRes.success
      ? unwrapList<unknown>(cancelRes.data, ["items", "bids", "data"])
      : [];
    if (cancelledList.length > 0) {
      return cancelledList.map(normalizeCancelledRow);
    }
    const allList = allBidsRes.success
      ? unwrapList<unknown>(allBidsRes.data, ["items", "bids", "data"])
      : [];
    return allList
      .map(normalizeCancelledRow)
      .filter((b) => b.status.toUpperCase() === "CANCELLED");
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      setBids(await fetchCancelled());
    } finally {
      setLoading(false);
    }
  }, [fetchCancelled]);

  useEffect(() => {
    let active = true;
    fetchCancelled()
      .then((data) => {
        if (active) setBids(data);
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
        b.vehicleOwnerName.toLowerCase().includes(q) ||
        b.vehicleNumber.toLowerCase().includes(q) ||
        String(b.orderId).includes(q)
    );
  }, [bids, search]);

  const handleSubmitFixedRate = async (values: { fixedRate: number }) => {
    if (!rebidTarget) return;
    setSubmitting(true);
    try {
      const res = await bffProxy("order/rebid", {
        method: "POST",
        body: {
          bidRequestId: rebidTarget.bidRequestId,
          orderId: rebidTarget.orderId,
          vehicleId: rebidTarget.vehicleId,
          vehicleNumber: rebidTarget.vehicleNumber,
          bidAmount: values.fixedRate,
          remarks: "Fixed-rate re-bid dispatch",
        },
      });
      if (res.success) {
        message.success("Fixed rate added and re-bid dispatched successfully.");
        setRebidTarget(null);
        form.resetFields();
        await loadData();
      } else {
        message.error(res.error?.message ?? "Failed to dispatch re-bid.");
      }
    } finally {
      setSubmitting(false);
    }
  };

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
      title: "Status",
      dataIndex: "status",
      render: (s: string) => <StatusTag status={s} />,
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
            form.setFieldsValue({ fixedRate: r.bidAmount || 0 });
          }}
        >
          Add Fixed Rate & Re-Bid
        </Button>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Cancelled Paid Bids & Re-Bid"
        subtitle="Manage paid bids cancelled by vehicle owners and assign a fixed rate to re-open bidding."
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Cancelled Bids" }]}
      />

      <DataTable<CancelledBidRow>
        rowKey="rowKey"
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
        searchPlaceholder="Search owner, vehicle number, order ID..."
        onRefresh={loadData}
      />

      <Modal
        open={Boolean(rebidTarget)}
        title="Add Fixed Rate for Re-Bid"
        onCancel={() => setRebidTarget(null)}
        onOk={() => form.submit()}
        okText="Submit Fixed Rate"
        confirmLoading={submitting}
      >
        <Form form={form} layout="vertical" onFinish={handleSubmitFixedRate}>
          <Form.Item
            name="fixedRate"
            label="Fixed Rate (NPR)"
            rules={[
              { required: true, message: "Please enter fixed rate" },
              {
                validator: (_, val) =>
                  val && Number(val) > 0
                    ? Promise.resolve()
                    : Promise.reject("Fixed rate must be greater than 0"),
              },
            ]}
          >
            <InputNumber style={{ width: "100%" }} min={100} step={500} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}

export default CancelledBidsView;
