"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  FileAddOutlined,
  PlusOutlined,
  RedoOutlined,
  TableOutlined,
  UploadOutlined,
  UserOutlined,
} from "@ant-design/icons";
import {
  Alert,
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
import type { BidItemDto, VehicleDto } from "@/core/contracts/domain";
import { useAppStore } from "@/core/store/useAppStore";
import { color } from "@/core/theme/tokens";
import { appMessage as message } from "@/core/theme/feedback";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { useDebouncedValue } from "@/features/shared/hooks/useDebouncedValue";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { formatNpr } from "./constants";
import {
  extractListTotal,
  formatScheduleWindow,
  isTimestampExpired,
  normalizeRequestOrderList,
  type NormalizedRequestOrderRow,
} from "./orderUtils";

type ShipperTabKey = "active" | "accepted" | "approval_pending" | "drafts";
type OwnerTabKey = "new" | "accepted" | "rejected" | "cancelled";

const SHIPPER_TAB_STATUS_QUERY: Record<Exclude<ShipperTabKey, "drafts">, string> = {
  active: "created,bidding_in_progress,canceled_by_vehicle_owner",
  accepted: "bidding_accepted,acknowledge_pending_of_bidder,acknowledge_pending_of_shipper",
  approval_pending: "approval_pending",
};

export function OrdersDashboardView() {
  const router = useRouter();
  const userProfile = useAppStore((s) => s.userProfile);
  const ownerMode = isVehicleOwner(userProfile);
  const canCreate = hasPermission(userProfile, ["bid_request:create", "order:create"]);
  const canViewDetail = hasPermission(userProfile, [
    "bid_request:detail",
    "bid_request:delete",
    "bid_request:update",
    "order:detail",
  ]);
  const canReprocess = hasPermission(userProfile, "bid_request:update");

  const [shipperTab, setShipperTab] = useState<ShipperTabKey>("active");
  const [ownerTab, setOwnerTab] = useState<OwnerTabKey>("new");

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rows, setRows] = useState<NormalizedRequestOrderRow[]>([]);
  const [drafts, setDrafts] = useState<NormalizedRequestOrderRow[]>([]);
  const [ownerBids, setOwnerBids] = useState<BidItemDto[]>([]);
  const [vehicles, setVehicles] = useState<VehicleDto[]>([]);
  const [total, setTotal] = useState(0);

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 350);
  const [filterOpen, setFilterOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [reprocessingId, setReprocessingId] = useState<number | null>(null);

  // Cancel confirm
  const [cancelTarget, setCancelTarget] = useState<{
    type: "order" | "bid";
    id: number;
    label: string;
  } | null>(null);
  const [cancelling, setCancelling] = useState(false);

  // Owner place-bid modal
  const [bidModalReq, setBidModalReq] = useState<NormalizedRequestOrderRow | null>(null);
  const [bidSubmitting, setBidSubmitting] = useState(false);
  const [bidForm] = Form.useForm();

  const fetchTabData = useCallback(async () => {
    try {
      if (ownerMode) {
      const ownerEndpoint =
        ownerTab === "new"
          ? "order/bid-request/new"
          : ownerTab === "accepted"
          ? "order/bid-request/accepted"
          : ownerTab === "rejected"
          ? "order/bid-request/rejected"
          : "order/bids";

      const [reqRes, bidsRes, vehRes] = await Promise.all([
        bffProxy<unknown>(ownerEndpoint, { query: { page, limit: pageSize } }),
        bffProxy<unknown>("order/bids", { query: { page, limit: pageSize } }),
        bffProxy<unknown>("vehicle", { query: { page: 1, limit: 100 } }),
      ]);
      const reqRows =
        reqRes.success && reqRes.data ? normalizeRequestOrderList(reqRes.data) : [];
      const bidsList =
        bidsRes.success && bidsRes.data
          ? unwrapList<BidItemDto>(bidsRes.data, ["items", "bids", "data"])
          : [];
      const vehList =
        vehRes.success && vehRes.data
          ? unwrapList<VehicleDto>(vehRes.data, ["items", "vehicles", "data"])
          : [];

      const failedRes = ownerTab === "cancelled" ? (!bidsRes.success ? bidsRes : null) : (!reqRes.success ? reqRes : null);
      return {
        kind: "owner" as const,
        rows: reqRows,
        total:
          ownerTab === "cancelled"
            ? bidsList.filter((b) => b.status.toUpperCase().includes("CANCEL")).length
            : reqRes.meta?.total ?? extractListTotal(reqRes.data, reqRows.length),
        bids: bidsList,
        vehicles: vehList,
        errorMsg: failedRes
          ? failedRes.error?.message ?? "Failed to load bid requests."
          : null,
      };
    }

    if (shipperTab === "drafts") {
      const draftsRes = await bffProxy<unknown>("order", {
        query: { status: "draft", page, limit: pageSize },
      });
      if (!draftsRes.success) {
        return {
          kind: "drafts" as const,
          drafts: [],
          total: 0,
          errorMsg: draftsRes.error?.message ?? "Failed to load draft requests.",
        };
      }
      const draftRows =
        draftsRes.data ? normalizeRequestOrderList(draftsRes.data) : [];
      return {
        kind: "drafts" as const,
        drafts: draftRows,
        total: draftsRes.meta?.total ?? extractListTotal(draftsRes.data, draftRows.length),
        errorMsg: null,
      };
    }

    const reqRes = await bffProxy<unknown>("order/requestandorder", {
      query: {
        status: statusFilter || SHIPPER_TAB_STATUS_QUERY[shipperTab],
        page,
        limit: pageSize,
      },
    });
    if (!reqRes.success) {
      return {
        kind: "requests" as const,
        rows: [],
        total: 0,
        errorMsg: reqRes.error?.message ?? "Failed to load requests.",
      };
    }
    const list = reqRes.data ? normalizeRequestOrderList(reqRes.data) : [];
    return {
      kind: "requests" as const,
      rows: list,
      total: reqRes.meta?.total ?? extractListTotal(reqRes.data, list.length),
      errorMsg: null,
    };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load requests.";
      return ownerMode
        ? { kind: "owner" as const, rows: [], total: 0, bids: [], vehicles: [], errorMsg: msg }
        : shipperTab === "drafts"
        ? { kind: "drafts" as const, drafts: [], total: 0, errorMsg: msg }
        : { kind: "requests" as const, rows: [], total: 0, errorMsg: msg };
    }
  }, [ownerMode, ownerTab, shipperTab, statusFilter, page, pageSize]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchTabData();
      setErrorMsg(result.errorMsg);
      if (result.errorMsg) message.error(result.errorMsg);
      if (result.kind === "owner") {
        setRows(result.rows);
        setOwnerBids(result.bids);
        setVehicles(result.vehicles);
        setTotal(result.total);
      } else if (result.kind === "drafts") {
        setDrafts(result.drafts);
        setTotal(result.total);
      } else {
        setRows(result.rows);
        setTotal(result.total);
      }
    } finally {
      setLoading(false);
    }
  }, [fetchTabData]);

  useEffect(() => {
    let active = true;
    fetchTabData()
      .then((result) => {
        if (!active) return;
        setErrorMsg(result.errorMsg);
        if (result.errorMsg) message.error(result.errorMsg);
        if (result.kind === "owner") {
          setRows(result.rows);
          setOwnerBids(result.bids);
          setVehicles(result.vehicles);
          setTotal(result.total);
        } else if (result.kind === "drafts") {
          setDrafts(result.drafts);
          setTotal(result.total);
        } else {
          setRows(result.rows);
          setTotal(result.total);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchTabData]);

  const handleReProcess = async (specId: number) => {
    setReprocessingId(specId);
    try {
      const res = await bffProxy(`order/extend-expiry-time/${specId}`, {
        method: "PUT",
        body: {},
      });
      if (res.success) {
        message.success("Request extended for 1 hour.");
        await loadData();
      } else {
        message.error(res.error?.message ?? "Cannot extend expiry time. Please try again.");
      }
    } finally {
      setReprocessingId(null);
    }
  };

  const handleCancelConfirm = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      if (cancelTarget.type === "order") {
        const res = await bffProxy(`order/${cancelTarget.id}`, {
          method: "DELETE",
          body: { status: "CANCELLED" },
        });
        if (res.success) {
          message.success(`${cancelTarget.label} cancelled`);
          await loadData();
        } else {
          message.error(res.error?.message ?? "Failed to cancel order");
        }
      } else {
        const res = await bffProxy("order/bid-request/cancel", {
          method: "POST",
          body: { bidRequestId: cancelTarget.id, bidId: cancelTarget.id },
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

  const handlePlaceBid = async (values: {
    vehicleId: number;
    bidAmount: number;
    remarks?: string;
  }) => {
    if (!bidModalReq) return;
    setBidSubmitting(true);
    try {
      const selectedVehicle = vehicles.find((v) => v.vehicleId === values.vehicleId);
      const res = await bffProxy("order/bid-request", {
        method: "POST",
        body: {
          bidRequestId: bidModalReq.bidRequestId,
          vehicleSpecificationId: bidModalReq.vehicleSpecificationId,
          orderId: bidModalReq.orderId,
          vehicleId: values.vehicleId,
          vehicleNumber: selectedVehicle?.vehicleNumber ?? "",
          biddingFare: values.bidAmount,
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

  const filteredRows = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.needNumber.toLowerCase().includes(q) ||
        r.requestNumber.toLowerCase().includes(q) ||
        r.vehicleTypeName.toLowerCase().includes(q) ||
        r.pickup.toLowerCase().includes(q) ||
        r.drop.toLowerCase().includes(q) ||
        r.createdBy.toLowerCase().includes(q) ||
        r.orderType.toLowerCase().includes(q)
    );
  }, [rows, debouncedSearch]);

  const filteredDrafts = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    if (!q) return drafts;
    return drafts.filter(
      (o) =>
        o.needNumber.toLowerCase().includes(q) ||
        o.pickup.toLowerCase().includes(q) ||
        o.drop.toLowerCase().includes(q) ||
        o.createdBy.toLowerCase().includes(q)
    );
  }, [drafts, debouncedSearch]);

  const filteredOwnerBids = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return ownerBids.filter((b) => {
      if (ownerTab === "cancelled") {
        const st = b.status.toUpperCase();
        if (!st.includes("CANCEL")) return false;
      }
      if (statusFilter && b.status.toUpperCase() !== statusFilter.toUpperCase()) return false;
      if (!q) return true;
      return (
        (b.vehicleNumber ?? "").toLowerCase().includes(q) ||
        (b.vehicleOwnerName ?? "").toLowerCase().includes(q) ||
        String(b.bidRequestId).includes(q)
      );
    });
  }, [ownerBids, ownerTab, statusFilter, debouncedSearch]);

  const renderBidsBadge = (cnt: number) => (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        borderRadius: 15,
        padding: "4px 10px",
        backgroundColor: "#F8F8F8",
        fontSize: 12,
        whiteSpace: "nowrap",
      }}
    >
      {cnt === 0 ? (
        <span>Waiting</span>
      ) : (
        <>
          <UserOutlined style={{ color: color.PRIMARY }} />
          <span>{cnt} Bids</span>
        </>
      )}
    </div>
  );

  // Exact 12 live columns for Requests and Bids
  const requestAndBidColumns: ColumnsType<NormalizedRequestOrderRow> = [
    {
      title: "Need Number",
      dataIndex: "needNumber",
      key: "needNumber",
      render: (val: string) => <Typography.Text strong>{val}</Typography.Text>,
    },
    {
      title: "Request Number",
      dataIndex: "requestNumber",
      key: "requestNumber",
    },
    {
      title: "Vehicle Type",
      dataIndex: "vehicleTypeName",
      key: "vehicleType",
    },
    {
      title: "Pickup",
      dataIndex: "pickup",
      key: "pickup",
    },
    {
      title: "Drop",
      dataIndex: "drop",
      key: "drop",
    },
    {
      title: "Created By",
      dataIndex: "createdBy",
      key: "createdBy",
    },
    {
      title: "Weight",
      dataIndex: "weightLabel",
      key: "weight",
    },
    {
      title: "Best Bid Price",
      dataIndex: "bestBidPrice",
      key: "bestBidPrice",
      render: (val: number | null) =>
        val !== null ? <Typography.Text strong>{formatNpr(val)}</Typography.Text> : "N/A",
    },
    {
      title: "Order Type",
      dataIndex: "orderType",
      key: "orderType",
      render: (val: string) => <Tag color="blue">{val}</Tag>,
    },
    {
      title: "No. of Bids",
      dataIndex: "noOfBids",
      key: "noOfBids",
      render: (cnt: number) => renderBidsBadge(cnt),
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (s: string) => <StatusTag status={s} />,
    },
    {
      title: "Action",
      key: "action",
      fixed: "right",
      render: (_, r) => {
        const specId = r.vehicleSpecificationId || r.bidRequestId || r.orderId;
        const lowerStatus = r.status.toLowerCase();
        const isExpired = lowerStatus === "expired" || isTimestampExpired(r.expiredAt);
        return (
          <Space size="small" wrap>
            {canViewDetail && (
              <Button
                size="small"
                type="link"
                onClick={() =>
                  router.push(
                    isExpired
                      ? `/orders/expired-request/${specId}`
                      : `/orders/bid-requests/${specId}`
                  )
                }
              >
                View
              </Button>
            )}
            {isExpired && (
              <Button
                size="small"
                type="link"
                onClick={() => router.push(`/orders/expired-request/${specId}`)}
              >
                Expired
              </Button>
            )}
            {isExpired && canReprocess && (
              <Button
                size="small"
                type="link"
                loading={reprocessingId === specId}
                onClick={() => void handleReProcess(specId)}
              >
                Re-Process
              </Button>
            )}
            {r.orderId > 0 && (
              <>
                <Button
                  size="small"
                  type="link"
                  onClick={() =>
                    router.push(
                      `/orders/history/${r.orderId}?bidRequestId=${r.bidRequestId || specId}`
                    )
                  }
                >
                  History
                </Button>
                <Button
                  size="small"
                  type="link"
                  icon={<RedoOutlined />}
                  onClick={() =>
                    router.push(`/orders/create?orderId=${r.orderId}&action=repeat`)
                  }
                >
                  Repeat
                </Button>
              </>
            )}
            {(lowerStatus === "new" ||
              lowerStatus === "created" ||
              lowerStatus === "bidding_in_progress") &&
              r.orderId > 0 && (
                <Button
                  size="small"
                  type="link"
                  danger
                  onClick={() =>
                    setCancelTarget({ type: "order", id: r.orderId, label: r.needNumber })
                  }
                >
                  Cancel
                </Button>
              )}
          </Space>
        );
      },
    },
  ];

  // Production Request Drafts columns
  const draftColumns: ColumnsType<NormalizedRequestOrderRow> = [
    {
      title: "Need Number",
      dataIndex: "needNumber",
      key: "needNumber",
      render: (val: string) => <Typography.Text strong>{val}</Typography.Text>,
    },
    {
      title: "From",
      dataIndex: "pickup",
      key: "from",
    },
    {
      title: "Pickup Date",
      key: "pickupDate",
      render: (_, r) =>
        formatScheduleWindow(r.pickupDate, r.pickupTimeFrom, r.pickupTimeTo),
    },
    {
      title: "To",
      dataIndex: "drop",
      key: "to",
    },
    {
      title: "Created By",
      dataIndex: "createdBy",
      key: "createdBy",
    },
    {
      title: "Delivery Date",
      key: "deliveryDate",
      render: (_, r) =>
        formatScheduleWindow(r.deliveryDate, r.deliveryTimeFrom, r.deliveryTimeTo),
    },
    {
      title: "Action",
      key: "action",
      fixed: "right",
      render: (_, r) => (
        <Space>
          <Button
            size="small"
            type="primary"
            onClick={() =>
              router.push(`/orders/create?orderId=${r.orderId}&action=draft`)
            }
          >
            View
          </Button>
          {r.orderId > 0 && (
            <Button
              size="small"
              danger
              onClick={() =>
                setCancelTarget({ type: "order", id: r.orderId, label: r.needNumber })
              }
            >
              Delete
            </Button>
          )}
        </Space>
      ),
    },
  ];

  const ownerLoadColumns: ColumnsType<NormalizedRequestOrderRow> = [
    {
      title: "Need Number",
      dataIndex: "needNumber",
      key: "needNumber",
      render: (val: string) => <Typography.Text strong>{val}</Typography.Text>,
    },
    {
      title: "Request Number",
      dataIndex: "requestNumber",
      key: "requestNumber",
    },
    {
      title: "Vehicle Type",
      dataIndex: "vehicleTypeName",
      key: "vehicleType",
    },
    {
      title: "Pickup",
      dataIndex: "pickup",
      key: "pickup",
    },
    {
      title: "Drop",
      dataIndex: "drop",
      key: "drop",
    },
    {
      title: "Weight",
      dataIndex: "weightLabel",
      key: "weight",
    },
    {
      title: "Best Bid Price",
      dataIndex: "bestBidPrice",
      key: "bestBidPrice",
      render: (v: number | null) =>
        v !== null ? <Typography.Text strong>{formatNpr(v)}</Typography.Text> : "N/A",
    },
    {
      title: "Order Type",
      dataIndex: "orderType",
      key: "orderType",
      render: (val: string) => <Tag color="blue">{val}</Tag>,
    },
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (s: string) => <StatusTag status={s} />,
    },
    {
      title: "Action",
      key: "action",
      fixed: "right",
      render: (_, r) => (
        <Space>
          {ownerTab === "new" && (
            <Button
              size="small"
              type="primary"
              onClick={() => {
                setBidModalReq(r);
                bidForm.setFieldsValue({ bidAmount: r.bestBidPrice ?? undefined });
              }}
            >
              Place Bid
            </Button>
          )}
          <Button
            size="small"
            onClick={() =>
              router.push(
                `/orders/bid-requests/${r.vehicleSpecificationId || r.bidRequestId || r.orderId}`
              )
            }
          >
            View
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
          {r.driverName && (
            <div style={{ fontSize: 12, color: color.TEXT }}>{r.driverName}</div>
          )}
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
      title: "Action",
      key: "action",
      render: (_, r) => (
        <Space>
          <Button
            size="small"
            type="link"
            onClick={() => router.push(`/orders/bid-details/${r.bidId}`)}
          >
            View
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

  const commonTableProps = {
    loading,
    page,
    pageSize,
    onPageChange: (p: number, s: number) => {
      setPage(p);
      setPageSize(s);
    },
    searchValue: search,
    onSearchChange: (v: string) => {
      setSearch(v);
      setPage(1);
    },
    onOpenFilter: () => setFilterOpen(true),
    onRefresh: loadData,
    scrollX: 1450,
  };

  return (
    <div>
      <PageHeader
        title={ownerMode ? "Bids" : "Requests & Bids"}
        subtitle={
          ownerMode
            ? "View all request & bids details."
            : "View your request details."
        }
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: ownerMode ? "Bids" : "Requests & Bids" },
        ]}
        extra={
          !ownerMode &&
          canCreate && (
            <Space wrap>
              <Button
                icon={<UploadOutlined />}
                onClick={() => router.push("/orders/create/csv")}
              >
                Via CSV file
              </Button>
              <Button
                icon={<TableOutlined />}
                onClick={() => router.push("/orders/create/table")}
              >
                Table Entry
              </Button>
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => router.push("/orders/create")}
              >
                + Create New Request
              </Button>
            </Space>
          )
        }
      />

      {errorMsg && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message="Unable to load requests"
          description={errorMsg}
          action={
            <Button size="small" onClick={() => void loadData()}>
              Retry
            </Button>
          }
        />
      )}

      {ownerMode ? (
        <Tabs
          activeKey={ownerTab}
          onChange={(k) => {
            setOwnerTab(k as OwnerTabKey);
            setPage(1);
          }}
          items={[
            {
              key: "new",
              label: "New",
              children: (
                <DataTable<NormalizedRequestOrderRow>
                  rowKey="rowKey"
                  columns={ownerLoadColumns}
                  dataSource={filteredRows}
                  total={search.trim() ? filteredRows.length : total}
                  searchPlaceholder="Search need no., request no., route, vehicle..."
                  {...commonTableProps}
                />
              ),
            },
            {
              key: "accepted",
              label: "Accepted",
              children: (
                <DataTable<NormalizedRequestOrderRow>
                  rowKey="rowKey"
                  columns={ownerLoadColumns}
                  dataSource={filteredRows}
                  total={search.trim() ? filteredRows.length : total}
                  searchPlaceholder="Search need no., request no., route, vehicle..."
                  {...commonTableProps}
                />
              ),
            },
            {
              key: "rejected",
              label: "Rejected",
              children: (
                <DataTable<NormalizedRequestOrderRow>
                  rowKey="rowKey"
                  columns={ownerLoadColumns}
                  dataSource={filteredRows}
                  total={search.trim() ? filteredRows.length : total}
                  searchPlaceholder="Search need no., request no., route, vehicle..."
                  {...commonTableProps}
                />
              ),
            },
            {
              key: "cancelled",
              label: "Cancelled",
              children: (
                <DataTable<BidItemDto>
                  rowKey="bidId"
                  columns={ownerBidColumns}
                  dataSource={filteredOwnerBids}
                  total={filteredOwnerBids.length}
                  searchPlaceholder="Search by vehicle number or bid..."
                  {...commonTableProps}
                  scrollX={900}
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
            setStatusFilter(undefined);
            setPage(1);
          }}
          items={[
            {
              key: "active",
              label: "New Requests",
              children: (
                <DataTable<NormalizedRequestOrderRow>
                  rowKey="rowKey"
                  columns={requestAndBidColumns}
                  dataSource={filteredRows}
                  total={search.trim() ? filteredRows.length : total}
                  searchPlaceholder="Search need no., request no., pickup, drop..."
                  toolbarExtra={
                    <Button
                      icon={<FileAddOutlined />}
                      onClick={() => router.push("/orders/bid-requests")}
                    >
                      All Bid Requests
                    </Button>
                  }
                  {...commonTableProps}
                />
              ),
            },
            {
              key: "accepted",
              label: "Accepted Requests",
              children: (
                <DataTable<NormalizedRequestOrderRow>
                  rowKey="rowKey"
                  columns={requestAndBidColumns}
                  dataSource={filteredRows}
                  total={search.trim() ? filteredRows.length : total}
                  searchPlaceholder="Search need no., request no., pickup, drop..."
                  {...commonTableProps}
                />
              ),
            },
            {
              key: "approval_pending",
              label: "Approval Pending",
              children: (
                <DataTable<NormalizedRequestOrderRow>
                  rowKey="rowKey"
                  columns={requestAndBidColumns}
                  dataSource={filteredRows}
                  total={search.trim() ? filteredRows.length : total}
                  searchPlaceholder="Search need no., request no., pickup, drop..."
                  {...commonTableProps}
                />
              ),
            },
            {
              key: "drafts",
              label: "Request Drafts",
              children: (
                <DataTable<NormalizedRequestOrderRow>
                  rowKey="rowKey"
                  columns={draftColumns}
                  dataSource={filteredDrafts}
                  total={search.trim() ? filteredDrafts.length : total}
                  searchPlaceholder="Search need no., pickup, drop, created by..."
                  {...commonTableProps}
                  scrollX={1100}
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
                { value: "created", label: "Created" },
                { value: "bidding_in_progress", label: "Bidding In Progress" },
                { value: "canceled_by_vehicle_owner", label: "Canceled By Vehicle Owner" },
                { value: "bidding_accepted", label: "Bidding Accepted" },
                { value: "approval_pending", label: "Approval Pending" },
                { value: "payment_accepted", label: "Payment Accepted" },
                { value: "order_in_progress", label: "Order In Progress" },
                { value: "expired", label: "Expired" },
                { value: "canceled_by_shipper", label: "Canceled By Shipper" },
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
        title={`Place Bid — ${bidModalReq?.needNumber ?? ""}`}
        onCancel={() => setBidModalReq(null)}
        onOk={() => bidForm.submit()}
        okText="Submit Bid"
        confirmLoading={bidSubmitting}
      >
        {bidModalReq && (
          <div style={{ marginBottom: 12, fontSize: 13, color: color.TEXT }}>
            <div>
              <strong>Route:</strong> {bidModalReq.pickup} → {bidModalReq.drop}
            </div>
            <div>
              <strong>Shipper Offer:</strong>{" "}
              {bidModalReq.bestBidPrice !== null
                ? formatNpr(bidModalReq.bestBidPrice)
                : "N/A"}{" "}
              ({bidModalReq.weightLabel})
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
