"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { EditOutlined, EyeOutlined, PlusOutlined } from "@ant-design/icons";
import { Button, Modal, Space, Tag, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import type { ContractDto } from "@/core/contracts/domain";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { unwrapList } from "@/features/users-roles/utils";
import { bffProxy } from "@/features/shared/utils/bffClient";

export function FixedVehicleContractListView() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [contracts, setContracts] = useState<ContractDto[]>([]);
  const [search, setSearch] = useState("");
  const [previewContract, setPreviewContract] = useState<ContractDto | null>(null);

  const fetchContracts = useCallback(async () => {
    const res = await bffProxy<unknown>("order/contract", {
      query: { page: 1, limit: 100 },
    });
    return res.success
      ? unwrapList<ContractDto>(res.data, ["items", "contracts", "data"]).filter(
          (c) => c.contractType === "FIXED_VEHICLE"
        )
      : [];
  }, []);

  const loadContracts = useCallback(async () => {
    setLoading(true);
    try {
      setContracts(await fetchContracts());
    } finally {
      setLoading(false);
    }
  }, [fetchContracts]);

  useEffect(() => {
    let active = true;
    fetchContracts()
      .then((data) => {
        if (active) setContracts(data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchContracts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return contracts;
    return contracts.filter(
      (c) =>
        c.contractNumber.toLowerCase().includes(q) ||
        c.partyName.toLowerCase().includes(q)
    );
  }, [contracts, search]);

  const columns: ColumnsType<ContractDto> = [
    {
      title: "Contract #",
      dataIndex: "contractNumber",
      render: (v: string) => <Typography.Text strong>{v}</Typography.Text>,
    },
    {
      title: "Carrier / Party",
      dataIndex: "partyName",
    },
    {
      title: "Vehicles",
      dataIndex: "totalVehicles",
      render: (n?: number) => <Tag color="orange">{n ?? 1} Vehicles</Tag>,
    },
    {
      title: "Start Date",
      dataIndex: "startDate",
    },
    {
      title: "End Date",
      dataIndex: "endDate",
    },
    {
      title: "Rate",
      key: "rate",
      render: (_, r) =>
        r.rateAmount ? `NPR ${r.rateAmount.toLocaleString()} (${r.rateUnit ?? "Monthly"})` : "—",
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
        <Space>
          <Button
            size="small"
            type="link"
            icon={<EyeOutlined />}
            onClick={() => setPreviewContract(r)}
          >
            View
          </Button>
          <Button
            size="small"
            type="link"
            icon={<EditOutlined />}
            onClick={() =>
              router.push(`/edit/fixed-vehicle-contract?id=${r.contractId}`)
            }
          >
            Edit
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Fixed Vehicle Contracts"
        subtitle="Manage dedicated fixed-fleet vehicle contracts and monthly retainer schedules."
        backHref="/contract"
        breadcrumbs={[
          { title: "Contracts", href: "/contract" },
          { title: "Fixed Vehicle Contracts" },
        ]}
        extra={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => router.push("/add/fixed-vehicle-contract")}
          >
            Generate Fixed Contract
          </Button>
        }
      />

      <DataTable<ContractDto>
        rowKey="contractId"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search contract # or party..."
        onRefresh={loadContracts}
      />

      <Modal
        open={Boolean(previewContract)}
        title={`Fixed Vehicle Contract — ${previewContract?.contractNumber ?? ""}`}
        onCancel={() => setPreviewContract(null)}
        footer={[
          <Button key="close" onClick={() => setPreviewContract(null)}>
            Close
          </Button>,
          previewContract && (
            <Button
              key="edit"
              type="primary"
              icon={<EditOutlined />}
              onClick={() => {
                const id = previewContract.contractId;
                setPreviewContract(null);
                router.push(`/edit/fixed-vehicle-contract?id=${id}`);
              }}
            >
              Edit
            </Button>
          ),
        ]}
        width={640}
      >
        {previewContract && (
          <div>
            <p>
              <strong>Party:</strong> {previewContract.partyName}
            </p>
            <p>
              <strong>Period:</strong> {previewContract.startDate} to{" "}
              {previewContract.endDate}
            </p>
            <p>
              <strong>Vehicles:</strong> {previewContract.totalVehicles ?? 1}
            </p>
            <p>
              <strong>Rate:</strong>{" "}
              {previewContract.rateAmount
                ? `NPR ${previewContract.rateAmount.toLocaleString()} (${
                    previewContract.rateUnit ?? "Monthly"
                  })`
                : "—"}
            </p>
            {previewContract.notes && (
              <p>
                <strong>Notes:</strong> {previewContract.notes}
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

export default FixedVehicleContractListView;
