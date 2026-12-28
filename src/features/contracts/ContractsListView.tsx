"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  EyeOutlined,
  FileTextOutlined,
  PlusOutlined } from "@ant-design/icons";
import { Button,
  Space,
  Tabs,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import type { ContractDto } from "@/core/contracts/domain";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { unwrapList } from "@/features/users-roles/utils";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { appMessage as message } from "@/core/theme/feedback";

type ContractTab = "SHIPPER" | "VEHICLE_OWNER" | "ALL";

export function ContractsListView() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<ContractTab>("SHIPPER");
  const [loading, setLoading] = useState(true);
  const [contracts, setContracts] = useState<ContractDto[]>([]);
  const [search, setSearch] = useState("");
  const [terminateTarget, setTerminateTarget] = useState<ContractDto | null>(null);
  const [terminating, setTerminating] = useState(false);

  const fetchContracts = useCallback(async () => {
    const res = await bffProxy<unknown>("order/contract", {
      query: { page: 1, limit: 100 },
    });
    return res.success
      ? unwrapList<ContractDto>(res.data, ["items", "contracts", "data"])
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
    return contracts.filter((c) => {
      if (activeTab !== "ALL" && c.contractType !== activeTab) return false;
      if (!q) return true;
      return (
        c.contractNumber.toLowerCase().includes(q) ||
        c.partyName.toLowerCase().includes(q) ||
        c.contractType.toLowerCase().includes(q)
      );
    });
  }, [contracts, activeTab, search]);

  const handleTerminate = async () => {
    if (!terminateTarget) return;
    setTerminating(true);
    try {
      const res = await bffProxy("order/contract", {
        method: "POST",
        body: { contractId: terminateTarget.contractId, status: "TERMINATED" },
      });
      if (res.success) {
        message.success(`Contract ${terminateTarget.contractNumber} terminated.`);
        await loadContracts();
      } else {
        message.error(res.error?.message ?? "Failed to update contract.");
      }
    } finally {
      setTerminating(false);
      setTerminateTarget(null);
    }
  };

  const columns: ColumnsType<ContractDto> = [
    {
      title: "Contract #",
      dataIndex: "contractNumber",
      render: (num: string) => <Typography.Text strong>{num}</Typography.Text>,
    },
    {
      title: "Type",
      dataIndex: "contractType",
      render: (t: string) => <Tag color="blue">{t.replace(/_/g, " ")}</Tag>,
    },
    {
      title: "Contracting Party",
      dataIndex: "partyName",
    },
    {
      title: "Validity Period",
      key: "period",
      render: (_, r) => `${r.startDate} → ${r.endDate}`,
    },
    {
      title: "Rate",
      key: "rate",
      render: (_, r) =>
        r.rateAmount ? `NPR ${r.rateAmount.toLocaleString()} (${r.rateUnit ?? "Fixed"})` : "—",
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
            onClick={() => router.push(`/contract-details/${r.contractId}`)}
          >
            Details
          </Button>
          {r.status === "ACTIVE" && (
            <Button
              size="small"
              type="link"
              danger
              onClick={() => setTerminateTarget(r)}
            >
              Terminate
            </Button>
          )}
        </Space>
      ),
    },
  ];

  const createTypeSlug = activeTab === "VEHICLE_OWNER" ? "vehicle-owner" : "shipper";

  return (
    <div>
      <PageHeader
        title="Contracts"
        subtitle="Manage Shipper, Vehicle Owner, and fleet agreements."
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Contracts" }]}
        extra={
          <Space wrap>
            <Button icon={<FileTextOutlined />} onClick={() => router.push("/digital-contract")}>
              Digital Contract
            </Button>
            <Button onClick={() => router.push("/fixed-vehicle-contract")}>
              Fixed Vehicle
            </Button>
            <Button onClick={() => router.push("/variable-vehicle-contract")}>
              Variable Vehicle
            </Button>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => router.push(`/add/contract/${createTypeSlug}`)}
            >
              Generate Contract
            </Button>
          </Space>
        }
      />

      <Tabs
        activeKey={activeTab}
        onChange={(k) => setActiveTab(k as ContractTab)}
        items={[
          { key: "SHIPPER", label: "Shipper Contracts" },
          { key: "VEHICLE_OWNER", label: "Vehicle Owner Contracts" },
          { key: "ALL", label: "All Contracts" },
        ]}
      />

      <DataTable<ContractDto>
        rowKey="contractId"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search contract #, party name..."
        onRefresh={loadContracts}
      />

      <ConfirmModal
        open={Boolean(terminateTarget)}
        title={`Terminate ${terminateTarget?.contractNumber ?? "Contract"}?`}
        description="Terminating this contract marks it inactive for future dispatches."
        confirmText="Terminate Contract"
        danger
        loading={terminating}
        onConfirm={handleTerminate}
        onCancel={() => setTerminateTarget(null)}
      />
    </div>
  );
}

export default ContractsListView;
