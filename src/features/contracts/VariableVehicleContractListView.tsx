"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { EditOutlined, EyeOutlined, PlusOutlined } from "@ant-design/icons";
import { Alert, Button, Modal, Space, Typography } from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import { appMessage as message } from "@/core/theme/feedback";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import RichTextEditor from "./RichTextEditor";

interface VariableContractRow {
  contractId: number;
  sn: number;
  contractName: string;
  vehicleType: string;
  numberOfVehicle: number | string;
  template: string;
}

function normalizeVariableRow(raw: unknown, idx: number): VariableContractRow {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const tpl =
    typeof o.template === "string" && o.template.trim()
      ? o.template
      : `<p>${String(o.notes ?? o.contractName ?? o.partyName ?? "Variable Vehicle Contract")}</p>`;
  return {
    contractId: Number(o.contractId ?? idx + 1),
    sn: idx + 1,
    contractName: String(o.contractName ?? o.partyName ?? o.contractNumber ?? "-"),
    vehicleType: String(o.vehicleTypeName ?? o.vehicleType ?? "-"),
    numberOfVehicle:
      o.numberOfVehicle !== undefined
        ? Number(o.numberOfVehicle)
        : o.totalVehicles !== undefined
        ? Number(o.totalVehicles)
        : "-",
    template: tpl,
  };
}

export function VariableVehicleContractListView() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [contracts, setContracts] = useState<VariableContractRow[]>([]);
  const [search, setSearch] = useState("");
  const [previewContract, setPreviewContract] = useState<VariableContractRow | null>(null);

  const fetchContracts = useCallback(async () => {
    try {
      const res = await bffProxy<unknown>("order/contract", {
        query: { type: "variable-vehicle", page: 1, limit: 100 },
      });
      if (!res.success) {
        return {
          rows: [] as VariableContractRow[],
          errorMsg: res.error?.message ?? "Failed to load variable vehicle contracts.",
        };
      }
      if (!res.data) return { rows: [] as VariableContractRow[], errorMsg: null };
      const rawList = unwrapList<Record<string, unknown>>(res.data, [
        "items",
        "contracts",
        "data",
      ]);
      const filteredVar = rawList.filter((c) => {
        const ct = String(c.contractType ?? c.type ?? "")
          .toUpperCase()
          .replace(/-/g, "_");
        return !ct || ct.includes("VARIABLE");
      });
      return { rows: filteredVar.map(normalizeVariableRow), errorMsg: null };
    } catch (err) {
      return {
        rows: [] as VariableContractRow[],
        errorMsg:
          err instanceof Error
            ? err.message
            : "Failed to load variable vehicle contracts.",
      };
    }
  }, []);

  const loadContracts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchContracts();
      setErrorMsg(res.errorMsg);
      if (res.errorMsg) message.error(res.errorMsg);
      setContracts(res.rows);
    } finally {
      setLoading(false);
    }
  }, [fetchContracts]);

  useEffect(() => {
    let active = true;
    fetchContracts()
      .then((res) => {
        if (!active) return;
        setErrorMsg(res.errorMsg);
        if (res.errorMsg) message.error(res.errorMsg);
        setContracts(res.rows);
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
        c.contractName.toLowerCase().includes(q) ||
        c.vehicleType.toLowerCase().includes(q)
    );
  }, [contracts, search]);

  // Exact 5 live columns specified for /variable-vehicle-contract
  const columns: ColumnsType<VariableContractRow> = [
    {
      title: "S.N.",
      dataIndex: "sn",
      key: "sn",
      width: 80,
    },
    {
      title: "Contract Name",
      dataIndex: "contractName",
      key: "contractName",
      render: (v: string) => <Typography.Text strong>{v}</Typography.Text>,
    },
    {
      title: "Vehicle Type",
      dataIndex: "vehicleType",
      key: "vehicleType",
    },
    {
      title: "Number of Vehicle",
      dataIndex: "numberOfVehicle",
      key: "numberOfVehicle",
    },
    {
      title: "Action",
      key: "action",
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
              router.push(`/edit/variable-vehicle-contract?id=${r.contractId}`)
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
        title="Variable Vehicle Contracts"
        subtitle="Manage demand-based variable vehicle allocations and customized contract templates."
        backHref="/contract"
        breadcrumbs={[
          { title: "Contract", href: "/contract" },
          { title: "Variable Vehicle Contracts" },
        ]}
        extra={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => router.push("/add/variable-vehicle-contract")}
          >
            + Generate Contract
          </Button>
        }
      />

      {errorMsg && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message="Unable to load variable vehicle contracts"
          description={errorMsg}
          action={
            <Button size="small" onClick={() => void loadContracts()}>
              Retry
            </Button>
          }
        />
      )}

      <DataTable<VariableContractRow>
        rowKey="contractId"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search contract name or vehicle type..."
        onRefresh={loadContracts}
      />

      <Modal
        open={Boolean(previewContract)}
        title="Contract Template"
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
                router.push(`/edit/variable-vehicle-contract?id=${id}`);
              }}
            >
              Edit
            </Button>
          ),
        ]}
        width={760}
      >
        {previewContract && (
          <RichTextEditor value={previewContract.template} readOnly height={380} />
        )}
      </Modal>
    </div>
  );
}

export default VariableVehicleContractListView;
