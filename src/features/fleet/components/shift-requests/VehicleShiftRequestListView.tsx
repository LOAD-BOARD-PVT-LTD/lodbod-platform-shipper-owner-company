"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { EyeOutlined } from "@ant-design/icons";
import { Button, Form, Select, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { color } from "@/core/theme/tokens";
import DataTable from "@/features/shared/components/DataTable";
import FilterDrawer from "@/features/shared/components/FilterDrawer";
import PageHeader from "@/features/shared/components/PageHeader";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { fleetApi } from "../../api/fleetApi";
import {
  normalizeShiftRequest,
  type NormalizedShiftRequest,
} from "../../api/fleetNormalizers";

export function VehicleShiftRequestListView() {
  const router = useRouter();
  const [requests, setRequests] = useState<NormalizedShiftRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftStatus, setDraftStatus] = useState<string | undefined>();
  const [appliedStatus, setAppliedStatus] = useState<string | undefined>();

  const fetchRequests = useCallback(async () => {
    const res = await fleetApi.listShiftRequests({ page: 1, limit: 100 });
    if (res.success && res.data) {
      return unwrapList<unknown>(res.data, [
        "items",
        "allVehicleRequest",
        "shiftRequests",
        "data",
      ]).map(normalizeShiftRequest);
    }
    return null;
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchRequests();
      if (list) setRequests(list);
    } finally {
      setLoading(false);
    }
  }, [fetchRequests]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const list = await fetchRequests();
        if (active && list) setRequests(list);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [fetchRequests]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (appliedStatus && r.status !== appliedStatus) return false;
      if (!q) return true;
      return (
        (r.vehicleOwnerName ?? r.requestedBy).toLowerCase().includes(q) ||
        r.currentVehicleNumber.toLowerCase().includes(q) ||
        r.requestedVehicleNumber.toLowerCase().includes(q) ||
        r.tripCode.toLowerCase().includes(q)
      );
    });
  }, [requests, search, appliedStatus]);

  const columns: ColumnsType<NormalizedShiftRequest> = [
    {
      title: "Vehicle Owner",
      key: "vehicleOwnerName",
      render: (_, r) => (
        <Link href={`/vehicle-shift-requests/details/${r.shiftRequestId}`} style={{ fontWeight: 600 }}>
          {r.vehicleOwnerName || r.requestedBy || "—"}
        </Link>
      ),
    },
    {
      title: "Current Vehicle No.",
      dataIndex: "currentVehicleNumber",
      key: "currentVehicleNumber",
      render: (val: string) => val || "—",
    },
    {
      title: "Requested Vehicle No.",
      dataIndex: "requestedVehicleNumber",
      key: "requestedVehicleNumber",
      render: (val: string) => <Typography.Text strong>{val || "—"}</Typography.Text>,
    },
    {
      title: "Action",
      key: "action",
      width: 120,
      render: (_, r) => (
        <Button
          type="link"
          size="small"
          icon={<EyeOutlined />}
          style={{ color: color.PRIMARY, fontWeight: 600 }}
          onClick={() =>
            router.push(`/vehicle-shift-requests/details/${r.shiftRequestId}`)
          }
        >
          View
        </Button>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Vehicle Shift Requests"
        subtitle="Track and manage vehicle shift requests"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Vehicle Shift Requests" }]}
      />

      <DataTable<NormalizedShiftRequest>
        rowKey="shiftRequestId"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        searchValue={search}
        searchPlaceholder="Search owner, current vehicle, requested vehicle..."
        onSearchChange={setSearch}
        onOpenFilter={() => setFilterOpen(true)}
        activeFilterCount={appliedStatus ? 1 : 0}
        onRefresh={() => void loadData()}
      />

      <FilterDrawer
        open={filterOpen}
        title="Filter Vehicle Shift Requests"
        onClose={() => setFilterOpen(false)}
        onApply={() => {
          setAppliedStatus(draftStatus);
          setFilterOpen(false);
        }}
        onReset={() => {
          setDraftStatus(undefined);
          setAppliedStatus(undefined);
          setFilterOpen(false);
        }}
      >
        <Form layout="vertical">
          <Form.Item label="Status">
            <Select
              allowClear
              placeholder="All statuses"
              value={draftStatus}
              onChange={setDraftStatus}
              options={[
                { label: "Pending", value: "PENDING" },
                { label: "Approved", value: "APPROVED" },
                { label: "Rejected", value: "REJECTED" },
              ]}
            />
          </Form.Item>
        </Form>
      </FilterDrawer>
    </div>
  );
}

export default VehicleShiftRequestListView;
