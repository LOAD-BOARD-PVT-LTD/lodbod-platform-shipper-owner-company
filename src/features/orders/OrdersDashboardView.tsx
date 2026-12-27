"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  FileAddOutlined,
  PlusOutlined,
  RedoOutlined,
  TableOutlined,
  UploadOutlined,
  } from "@ant-design/icons";
import {
  Button,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Tabs,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import { hasPermission, isVehicleOwner } from "@/core/auth/rbac";
import type { BidItemDto, BidRequestDto, OrderDto, VehicleDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import { color } from "@/core/theme/tokens";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatNpr } from "./constants";
import { appMessage as message } from "@/core/theme/feedback";

type ShipperTabKey = "active" | "accepted" | "drafts" | "expired";
type OwnerTabKey = "available" | "my_bids";

export function OrdersDashboardView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const ownerMode = isVehicleOwner(userProfile);
  const canCreate = hasPermission(userProfile, ["bid_request:create", "order:create"]);

  const [shipperTab, setShipperTab] = useState<ShipperTabKey>("active");
  const [ownerTab, setOwnerTab] = useState<OwnerTabKey>("available");

  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<OrderDto[]>([]);
  const [bidRequests, setBidRequests] = useState<BidRequestDto[]>([]);
  const [bids, setBids] = useState<BidItemDto[]>([]);
  const [vehicles, setVehicles] = useState<VehicleDto[]>([]);

  const [search, setSearch] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Cancel confirm
  const [cancelTarget, setCancelTarget] = useState<{ type: "order" | "bid"; id: number; label: string } | null>(null);
  const [cancelling, setCancelling] = useState(false);

  // Owner place-bid modal
  const [bidModalReq, setBidModalReq] = useState<BidRequestDto | null>(null);
  const [bidSubmitting, setBidSubmitting] = useState(false);
  const [bidForm] = Form.useForm();

  const fetchAll = useCallback(async () => {
    const [ordersRes, bidReqsRes, bidsRes, vehRes] = await Promise.all([
      bffProxy<OrderDto[]>("order", { query: { page: 1, limit: 100 } }),
      bffProxy<BidRequestDto[]>("order/bid-request", { query: { page: 1, limit: 100 } }),
      bffProxy<BidItemDto[]>("order/bids", { query: { page: 1, limit: 100 } }),
      ownerMode
        ? bffProxy<VehicleDto[]>("vehicle", { query: { page: 1, limit: 100 } })
        : Promise.resolve(null),
    ]);
    return {
      orders: ordersRes.success && Array.isArray(ordersRes.data) ? ordersRes.data : null,
      bidRequests:
        bidReqsRes.success && Array.isArray(bidReqsRes.data) ? bidReqsRes.data : null,
      bids: bidsRes.success && Array.isArray(bidsRes.data) ? bidsRes.data : null,
      vehicles:
        vehRes && vehRes.success && Array.isArray(vehRes.data) ? vehRes.data : null,
    };
  }, [ownerMode]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchAll();
      if (result.orders) setOrders(result.orders);
      if (result.bidRequests) setBidRequests(result.bidRequests);
      if (result.bids) setBids(result.bids);
      if (result.vehicles) setVehicles(result.vehicles);
    } finally {
      setLoading(false);
    }
  }, [fetchAll]);

  useEffect(() => {
    let active = true;
    fetchAll()
      .then((result) => {
        if (!active) return;
        if (result.orders) setOrders(result.orders);
        if (result.bidRequests) setBidRequests(result.bidRequests);
        if (result.bids) setBids(result.bids);
        if (result.vehicles) setVehicles(result.vehicles);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchAll]);

  const handleCancelConfirm = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      if (cancelTarget.type === "order") {
        const res = await bffProxy(`order/${cancelTarget.id}`, {
          method: "PUT",
          body: { status: "CANCELLED" },
        });
        if (res.success) {
          message.success(`${cancelTarget.label} cancelled`);
          await loadData();
        } else {
          message.error(res.error?.message ?? "Failed to cancel order");
        }
      } else {
        const res = await bffProxy(`order/bids`, {
          method: "PUT",
          body: { bidId: cancelTarget.id, status: "CANCELLED" },
        });
        if (res.success) {
          message.success("Bid cancelled");
          await loadData();
        } else {
          message.error(res.error?.message ?? "Failed to cancel bid");
        }
      }
    } finally {
      setCancelling(false);
      setCancelTarget(null);
    }
  };

  const handlePlaceBid = async (values: { vehicleId: number; bidAmount: number; remarks?: string }) => {
    if (!bidModalReq) return;
    setBidSubmitting(true);
    try {
      const selectedVehicle = vehicles.find((v) => v.vehicleId === values.vehicleId);
      const res = await bffProxy("order/bid-request", {
        method: "POST",
        body: {
          bidRequestId: bidModalReq.bidRequestId,
          orderId: bidModalReq.orderId,
          vehicleId: values.vehicleId,
          vehicleNumber: selectedVehicle?.vehicleNumber ?? "Ma Pra-03-001-Kha-4821",
          bidAmount: values.bidAmount,
          remarks: values.remarks ?? "",
        },
      });
      if (res.success) {
        message.success("Bid placed successfully");
        setBidModalReq(null);
        bidForm.resetFields();
        await loadData();
      } else {
        message.error(res.error?.message ?? "Unable to submit bid");
      }
    } finally {
      setBidSubmitting(false);
    }
  };

  // Filtered datasets for Shipper / Admin view
  const filteredBidRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bidRequests.filter((br) => {
      const matchesTab =
        shipperTab === "active"
          ? br.status === "NEW"
          : shipperTab === "accepted"
          ? br.status === "ACCEPTED" || br.status === "PAID"
          : shipperTab === "expired"
          ? br.status === "EXPIRED"
          : false;
      if (!matchesTab) return false;
      if (statusFilter && br.status !== statusFilter) return false;
      if (!q) return true;
      return (
        br.orderCode.toLowerCase().includes(q) ||
        br.pickupLocation.toLowerCase().includes(q) ||
        br.deliveryLocation.toLowerCase().includes(q) ||
        br.vehicleTypeName.toLowerCase().includes(q) ||
        br.shipperName.toLowerCase().includes(q)
      );
    });
  }, [bidRequests, shipperTab, statusFilter, search]);

  const filteredDraftOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (o.status !== "DRAFT") return false;
      if (!q) return true;
      return (
        o.orderCode.toLowerCase().includes(q) ||
        o.pickup.locationName.toLowerCase().includes(q) ||
        o.delivery.locationName.toLowerCase().includes(q)
      );
    });
  }, [orders, search]);

  // Vehicle owner datasets
  const availableLoads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bidRequests.filter((br) => {
      if (br.status !== "NEW") return false;
      if (statusFilter && br.status !== statusFilter) return false;
      if (!q) return true;
      return (
        br.orderCode.toLowerCase().includes(q) ||
        br.pickupLocation.toLowerCase().includes(q) ||
        br.deliveryLocation.toLowerCase().includes(q) ||
        br.vehicleTypeName.toLowerCase().includes(q)
      );
    });
  }, [bidRequests, statusFilter, search]);

  const ownerBids = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bids.filter((b) => {
      if (statusFilter && b.status !== statusFilter) return false;
      if (!q) return true;
      return (
        b.vehicleNumber.toLowerCase().includes(q) ||
        b.vehicleOwnerName.toLowerCase().includes(q) ||
        String(b.bidRequestId).includes(q)
      );
    });
  }, [bids, statusFilter, search]);

  const bidRequestColumns: ColumnsType<BidRequestDto> = [
    {
      title: "Order / Request",
      dataIndex: "orderCode",
      render: (_, r) => (
        <div>
          <Typography.Text strong>{r.orderCode}</Typography.Text>
          <div style={{ fontSize: 12, color: color.TEXT }}>REQ-{r.bidRequestId}</div>
        </div>
      ),
    },
    {
      title: "Route (Pickup → Delivery)",
      key: "route",
      render: (_, r) => (
        <div>
          <div>{r.pickupLocation}</div>
          <div style={{ fontSize: 12, color: color.TEXT }}>→ {r.deliveryLocation}</div>
        </div>
      ),
    },
    {
      title: "Vehicle & Weight",
      key: "vehicle",
      render: (_, r) => (
        <div>
          <div>{r.vehicleTypeName}</div>
          <Tag>{`${r.weight} ${r.unitName}`}</Tag>
        </div>
      ),
    },
    {
      title: "Offer Price",
      dataIndex: "offerPrice",
      render: (val: number) => <Typography.Text strong>{formatNpr(val)}</Typography.Text>,
    },
    {
      title: "Bids",
      dataIndex: "bidCount",
      render: (cnt: number) => <Tag color="orange">{cnt} Bids</Tag>,
    },
    {
      title: "Status",
      dataIndex: "status",
      render: (s: string) => <StatusTag status={s} />,
    },
    {
      title: "Actions",
      key: "actions",
      fixed: "right",
      render: (_, r) => (
        <Space size="small" wrap>
          {r.status === "EXPIRED" ? (
            <Button
              size="small"
              type="link"
              onClick={() => router.push(`/orders/expired-request/${r.bidRequestId}`)}
            >
              Manage Expired
            </Button>
          ) : (
            <Button
              size="small"
              type="link"
              onClick={() => router.push(`/orders/bid-requests/${r.bidRequestId}`)}
            >
              View Bids
            </Button>
          )}
          <Button
            size="small"
            type="link"
            onClick={() =>
              router.push(`/orders/history/${r.orderId}?bidRequestId=${r.bidRequestId}`)
            }
          >
            History
          </Button>
          <Button
            size="small"
            type="link"
            icon={<RedoOutlined />}
            onClick={() => router.push(`/orders/create?orderId=${r.orderId}&action=repeat`)}
          >
            Repeat
          </Button>
          {r.status === "NEW" && (
            <Button
              size="small"
              type="link"
              danger
              onClick={() =>
                setCancelTarget({ type: "order", id: r.orderId, label: r.orderCode })
              }
            >
              Cancel
            </Button>
          )}
        </Space>
      ),
    },
  ];

  const draftColumns: ColumnsType<OrderDto> = [
    {
      title: "Order Code",
      dataIndex: "orderCode",
      render: (code: string) => <Typography.Text strong>{code}</Typography.Text>,
    },
    {
      title: "Materials",
      dataIndex: "shipmentMaterials",
      render: (mats: string[]) => mats.join(", "),
    },
    {
      title: "Pickup → Delivery",
      key: "route",
      render: (_, r) => `${r.pickup.locationName} → ${r.delivery.locationName}`,
    },
    {
      title: "Weight",
      key: "weight",
      render: (_, r) => `${r.totalWeight} ${r.unitName}`,
    },
    {
      title: "Status",
      dataIndex: "status",
      render: (s: string) => <StatusTag status={s} />,
    },
    {
      title: "Actions",
      key: "actions",
      render: (_, r) => (
        <Space>
          <Button
            size="small"
            type="primary"
            onClick={() => router.push(`/orders/create?orderId=${r.orderId}&action=draft`)}
          >
            Resume Draft
          </Button>
          <Button
            size="small"
            danger
            onClick={() =>
              setCancelTarget({ type: "order", id: r.orderId, label: r.orderCode })
            }
          >
            Delete
          </Button>
        </Space>
      ),
    },
  ];

  const ownerLoadColumns: ColumnsType<BidRequestDto> = [
    {
      title: "Order Code",
      dataIndex: "orderCode",
      render: (c: string, r) => (
        <div>
          <Typography.Text strong>{c}</Typography.Text>
          <div style={{ fontSize: 12, color: color.TEXT }}>{r.shipperName}</div>
        </div>
      ),
    },
    {
      title: "Pickup → Delivery",
      key: "route",
      render: (_, r) => (
        <div>
          <div>{r.pickupLocation} ({r.pickupDate})</div>
          <div style={{ fontSize: 12, color: color.TEXT }}>
            → {r.deliveryLocation} ({r.deliveryDate})
          </div>
        </div>
      ),
    },
    {
      title: "Vehicle & Weight",
      key: "veh",
      render: (_, r) => `${r.vehicleTypeName} • ${r.weight} ${r.unitName}`,
    },
    {
      title: "Offer Price",
      dataIndex: "offerPrice",
      render: (v: number) => <Typography.Text strong>{formatNpr(v)}</Typography.Text>,
    },
    {
      title: "Status",
      dataIndex: "status",
      render: (s: string) => <StatusTag status={s} />,
    },
    {
      title: "Action",
      key: "action",
      render: (_, r) => (
        <Space>
          <Button
            size="small"
            type="primary"
            onClick={() => {
              setBidModalReq(r);
              bidForm.setFieldsValue({ bidAmount: r.offerPrice });
            }}
          >
            Place Bid
          </Button>
          <Button
            size="small"
            onClick={() => router.push(`/orders/bid-requests/${r.bidRequestId}`)}
          >
            Details
          </Button>
        </Space>
      ),
    },
  ];

  const ownerBidColumns: ColumnsType<BidItemDto> = [
    {
      title: "Bid ID",
      dataIndex: "bidId",
      render: (id: number) => <Typography.Text strong>BID-{id}</Typography.Text>,
    },
    {
      title: "Vehicle",
      key: "veh",
      render: (_, r) => (
        <div>
          <div>{r.vehicleNumber}</div>
          {r.driverName && <div style={{ fontSize: 12, color: color.TEXT }}>{r.driverName}</div>}
        </div>
      ),
    },
    {
      title: "Bid Amount",
      dataIndex: "bidAmount",
      render: (amt: number) => <Typography.Text strong>{formatNpr(amt)}</Typography.Text>,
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
      title: "Actions",
      key: "actions",
      render: (_, r) => (
        <Space>
          <Button
            size="small"
            type="link"
            onClick={() => router.push(`/orders/bid-details/${r.bidId}`)}
          >
            View Details
          </Button>
          {r.status === "PENDING" && (
            <Button
              size="small"
              type="link"
              danger
              onClick={() =>
                setCancelTarget({ type: "bid", id: r.bidId, label: `BID-${r.bidId}` })
              }
            >
              Cancel Bid
            </Button>
          )}
        </Space>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title={ownerMode ? "Available Loads & My Bids" : "Requests & Bids"}
        subtitle={
          ownerMode
            ? "Browse open shipper load requests, submit competitive freight bids, and track bid statuses."
            : "Create freight requests, review carrier bids, and manage active or draft orders."
        }
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Requests & Bids" }]}
        extra={
          !ownerMode &&
          canCreate && (
            <Space wrap>
              <Button icon={<UploadOutlined />} onClick={() => router.push("/orders/create/csv")}>
                Bulk CSV / Excel
              </Button>
              <Button icon={<TableOutlined />} onClick={() => router.push("/orders/create/table")}>
                Table Entry
              </Button>
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => router.push("/orders/create")}
              >
                Create New Request
              </Button>
            </Space>
          )
        }
      />

      {ownerMode ? (
        <Tabs
          activeKey={ownerTab}
          onChange={(k) => {
            setOwnerTab(k as OwnerTabKey);
            setPage(1);
          }}
          items={[
            {
              key: "available",
              label: `Available Load Requests (${availableLoads.length})`,
              children: (
                <DataTable<BidRequestDto>
                  rowKey="bidRequestId"
                  columns={ownerLoadColumns}
                  dataSource={availableLoads}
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
                  searchPlaceholder="Search by order code, route, vehicle type..."
                  onOpenFilter={() => setFilterOpen(true)}
                  onRefresh={loadData}
                />
              ),
            },
            {
              key: "my_bids",
              label: `My Submitted Bids (${ownerBids.length})`,
              children: (
                <DataTable<BidItemDto>
                  rowKey="bidId"
                  columns={ownerBidColumns}
                  dataSource={ownerBids}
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
                  searchPlaceholder="Search by vehicle number or bid..."
                  onOpenFilter={() => setFilterOpen(true)}
                  onRefresh={loadData}
                />
              ),
            },
          ]}
        />
      ) : (
        <Tabs
          activeKey={shipperTab}
          onChange={(k) => {
            setShipperTab(k as ShipperTabKey);
            setPage(1);
          }}
          items={[
            {
              key: "active",
              label: "New Requests",
              children: (
                <DataTable<BidRequestDto>
                  rowKey="bidRequestId"
                  columns={bidRequestColumns}
                  dataSource={filteredBidRequests}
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
                  searchPlaceholder="Search order code, location, vehicle type..."
                  onOpenFilter={() => setFilterOpen(true)}
                  onRefresh={loadData}
                  toolbarExtra={
                    <Button
                      icon={<FileAddOutlined />}
                      onClick={() => router.push("/orders/bid-requests")}
                    >
                      All Bid Requests
                    </Button>
                  }
                />
              ),
            },
            {
              key: "accepted",
              label: "Accepted Requests",
              children: (
                <DataTable<BidRequestDto>
                  rowKey="bidRequestId"
                  columns={bidRequestColumns}
                  dataSource={filteredBidRequests}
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
                  onOpenFilter={() => setFilterOpen(true)}
                  onRefresh={loadData}
                />
              ),
            },
            {
              key: "drafts",
              label: "Request Drafts",
              children: (
                <DataTable<OrderDto>
                  rowKey="orderId"
                  columns={draftColumns}
                  dataSource={filteredDraftOrders}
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
                  onRefresh={loadData}
                />
              ),
            },
            {
              key: "expired",
              label: "Expired Requests",
              children: (
                <DataTable<BidRequestDto>
                  rowKey="bidRequestId"
                  columns={bidRequestColumns}
                  dataSource={filteredBidRequests}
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
                  onRefresh={loadData}
                />
              ),
            },
          ]}
        />
      )}

      <FilterDrawer
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        onApply={() => {
          setPage(1);
          setFilterOpen(false);
        }}
        onReset={() => {
          setStatusFilter(undefined);
          setSearch("");
          setPage(1);
          setFilterOpen(false);
        }}
      >
        <Form layout="vertical">
          <Form.Item label="Status">
            <Select
              allowClear
              placeholder="Filter by status"
              value={statusFilter}
              onChange={(val) => setStatusFilter(val)}
              options={[
                { value: "NEW", label: "New / Open" },
                { value: "PENDING", label: "Pending" },
                { value: "ACCEPTED", label: "Accepted" },
                { value: "PAID", label: "Paid" },
                { value: "EXPIRED", label: "Expired" },
                { value: "CANCELLED", label: "Cancelled" },
              ]}
            />
          </Form.Item>
        </Form>
      </FilterDrawer>

      <ConfirmModal
        open={Boolean(cancelTarget)}
        title={`Cancel ${cancelTarget?.label ?? "item"}?`}
        description="This action will cancel the active request/bid and notify matching parties."
        confirmText="Yes, Cancel"
        danger
        loading={cancelling}
        onConfirm={handleCancelConfirm}
        onCancel={() => setCancelTarget(null)}
      />

      <Modal
        open={Boolean(bidModalReq)}
        title={`Place Bid — ${bidModalReq?.orderCode ?? ""}`}
        onCancel={() => setBidModalReq(null)}
        onOk={() => bidForm.submit()}
        okText="Submit Bid"
        confirmLoading={bidSubmitting}
        forceRender
      >
        {bidModalReq && (
          <div style={{ marginBottom: 12, fontSize: 13, color: color.TEXT }}>
            <div>
              <strong>Route:</strong> {bidModalReq.pickupLocation} → {bidModalReq.deliveryLocation}
            </div>
            <div>
              <strong>Shipper Offer:</strong> {formatNpr(bidModalReq.offerPrice)} (
              {bidModalReq.weight} {bidModalReq.unitName})
            </div>
          </div>
        )}
        <Form form={bidForm} layout="vertical" onFinish={handlePlaceBid}>
          <Form.Item
            name="vehicleId"
            label="Select Vehicle"
            rules={[{ required: true, message: "Please select a vehicle" }]}
          >
            <Select
              placeholder="Choose approved vehicle"
              options={vehicles.map((v) => ({
                value: v.vehicleId,
                label: `${v.vehicleNumber} (${v.vehicleTypeName ?? `${v.capacity} ${v.unitName ?? "Ton"}`})`,
              }))}
            />
          </Form.Item>
          <Form.Item
            name="bidAmount"
            label="Your Bid Fare (NPR)"
            rules={[{ required: true, message: "Please enter bid fare" }]}
          >
            <InputNumber style={{ width: "100%" }} min={500} step={500} />
          </Form.Item>
          <Form.Item name="remarks" label="Remarks">
            <Input.TextArea rows={2} placeholder="GPS active, immediate dispatch, etc." />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}

export default OrdersDashboardView;
