"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { EditOutlined, EyeOutlined, PlusOutlined } from "@ant-design/icons";
import { Alert, Button, Modal, Space, Tag } from "antd";
import type { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import { useRouter } from "next/navigation";
import { color } from "@/core/theme/tokens";
import { appMessage as message } from "@/core/theme/feedback";
import DataTable from "@/features/shared/components/DataTable";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import RichTextEditor from "./RichTextEditor";

interface FixedContractRow {
  contractId: number;
  sn: number;
  vehicleNumbers: string[];
  contractStartDate: string;
  contractEndDate: string;
  template: string;
  partyName?: string;
}

function normalizeFixedRow(raw: unknown, idx: number): FixedContractRow {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const listRaw = Array.isArray(o.vehicleNumberList) ? o.vehicleNumberList : [];
  const vehicleNumbers =
    listRaw.length > 0
      ? listRaw
          .map((v) => {
            if (typeof v === "string") return v;
            if (v && typeof v === "object") {
              return String((v as Record<string, unknown>).vehicleNumber ?? "");
            }
            return "";
          })
          .filter(Boolean)
      : o.contractNumber
      ? [`${String(o.contractNumber)} (${Number(o.totalVehicles ?? 1)} Vehicles)`]
      : [`Contract #${String(o.contractId ?? idx + 1)}`];

  const startRaw = o.contractStartDate ?? o.startDate;
  const endRaw = o.contractEndDate ?? o.endDate;
  const tpl =
    typeof o.template === "string" && o.template.trim()
      ? o.template
      : `<p>${String(o.notes ?? o.partyName ?? "Fixed Vehicle Contract")}</p>`;

  return {
    contractId: Number(o.contractId ?? idx + 1),
    sn: idx + 1,
    vehicleNumbers,
    contractStartDate: startRaw ? dayjs(String(startRaw)).format("YYYY-MM-DD") : "-",
    contractEndDate: endRaw ? dayjs(String(endRaw)).format("YYYY-MM-DD") : "-",
    template: tpl,
    partyName: typeof o.partyName === "string" ? o.partyName : undefined,
  };
}

export function FixedVehicleContractListView() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [contracts, setContracts] = useState<FixedContractRow[]>([]);
  const [search, setSearch] = useState("");
  const [previewContract, setPreviewContract] = useState<FixedContractRow | null>(null);

  const fetchContracts = useCallback(async () => {
    try {
      const res = await bffProxy<unknown>("order/contract", {
        query: { type: "fixed-vehicle", page: 1, limit: 100 },
      });
      if (!res.success) {
        return {
          rows: [] as FixedContractRow[],
          errorMsg: res.error?.message ?? "Failed to load fixed vehicle contracts.",
        };
      }
      if (!res.data) return { rows: [] as FixedContractRow[], errorMsg: null };
      const rawList = unwrapList<Record<string, unknown>>(res.data, [
        "items",
        "contracts",
        "data",
      ]);
      const filteredFixed = rawList.filter((c) => {
        const ct = String(c.contractType ?? c.type ?? "")
          .toUpperCase()
          .replace(/-/g, "_");
        return !ct || ct.includes("FIXED");
      });
      return { rows: filteredFixed.map(normalizeFixedRow), errorMsg: null };
    } catch (err) {
      return {
        rows: [] as FixedContractRow[],
        errorMsg:
          err instanceof Error ? err.message : "Failed to load fixed vehicle contracts.",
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
        c.vehicleNumbers.some((v) => v.toLowerCase().includes(q)) ||
        c.contractStartDate.toLowerCase().includes(q) ||
        c.contractEndDate.toLowerCase().includes(q) ||
        (c.partyName ?? "").toLowerCase().includes(q)
    );
  }, [contracts, search]);

  // Exact 5 live columns matching FixedVehicleContract.tsx
  const columns: ColumnsType<FixedContractRow> = [
    {
      title: "S.N.",
      dataIndex: "sn",
      key: "sn",
      width: 80,
    },
    {
      title: "Vehicle Numbers",
      dataIndex: "vehicleNumbers",
      key: "vehicleNumbers",
      render: (nums: string[]) => (
        <Space wrap size={[4, 4]}>
          {nums.map((num, idx) => (
            <Tag
              key={`${num}-${idx}`}
              color={color.WHITE}
              style={{ borderColor: color.PRIMARY, color: color.PRIMARY }}
            >
              {num}
            </Tag>
          ))}
        </Space>
      ),
    },
    {
      title: "Contract Start Date",
      dataIndex: "contractStartDate",
      key: "contractStartDate",
    },
    {
      title: "Contract End Date",
      dataIndex: "contractEndDate",
      key: "contractEndDate",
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
        subtitle="Manage dedicated fixed-fleet vehicle contracts and validity schedules."
        backHref="/contract"
        breadcrumbs={[
          { title: "Contract", href: "/contract" },
          { title: "Fixed Vehicle Contracts" },
        ]}
        extra={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => router.push("/add/fixed-vehicle-contract")}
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
          message="Unable to load fixed vehicle contracts"
          description={errorMsg}
          action={
            <Button size="small" onClick={() => void loadContracts()}>
              Retry
            </Button>
          }
        />
      )}

      <DataTable<FixedContractRow>
        rowKey="contractId"
        columns={columns}
        dataSource={filtered}
        loading={loading}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search vehicle number or date..."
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
                router.push(`/edit/fixed-vehicle-contract?id=${id}`);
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

export default FixedVehicleContractListView;
