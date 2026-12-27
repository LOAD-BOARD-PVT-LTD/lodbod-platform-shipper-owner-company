"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  DollarOutlined } from "@ant-design/icons";
import { Button,
  Form,
  InputNumber,
  Modal,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import type { BidItemDto } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatNpr } from "./constants";
import { appMessage as message } from "@/core/theme/feedback";

export function CancelledBidsView() {
  const [loading, setLoading] = useState(true);
  const [bids, setBids] = useState<BidItemDto[]>([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [rebidTarget, setRebidTarget] = useState<BidItemDto | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [form] = Form.useForm();

  const fetchCancelled = useCallback(async () => {
    const [cancelRes, allBidsRes] = await Promise.all([
      bffProxy<BidItemDto[]>("order/paid-bid/cancel", { query: { page: 1, limit: 100 } }),
      bffProxy<BidItemDto[]>("order/bids", { query: { page: 1, limit: 100 } }),
    ]);
    return cancelRes.success && Array.isArray(cancelRes.data) && cancelRes.data.length > 0
      ? cancelRes.data
      : allBidsRes.success && Array.isArray(allBidsRes.data)
      ? allBidsRes.data.filter((b) => b.status === "CANCELLED")
      : [];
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

  const columns: ColumnsType<BidItemDto> = [
    {
      title: "Bid / Order",
      key: "id",
      render: (_, r) => (
        <div>
          <Typography.Text strong>BID-{r.bidId}</Typography.Text>
          <div style={{ fontSize: 12, color: color.TEXT }}>Order #{r.orderId}</div>
        </div>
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
      title: "Previous Bid Fare",
      dataIndex: "bidAmount",
      render: (a: number) => <Typography.Text strong>{formatNpr(a)}</Typography.Text>,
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
            form.setFieldsValue({ fixedRate: r.bidAmount });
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

      <DataTable<BidItemDto>
        rowKey="bidId"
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
        forceRender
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
