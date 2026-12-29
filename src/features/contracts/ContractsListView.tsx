"use client";

import React, { useCallback, useEffect, useState } from "react";
import { EditOutlined, FileTextOutlined, PlusOutlined } from "@ant-design/icons";
import { Alert, Button, Card, Skeleton, Space, Tabs, Typography } from "antd";
import { useRouter } from "next/navigation";
import { color } from "@/core/theme/tokens";
import { appMessage as message } from "@/core/theme/feedback";
import EmptyState from "@/features/shared/components/EmptyState";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import RichTextEditor from "./RichTextEditor";

type ContractTabKey = "shipper" | "vehicle-owner";

interface ContractTemplateItem {
  contractId: number;
  template: string;
  contractNumber?: string;
  partyName?: string;
  updatedAt?: string;
}

function normalizeContractItem(raw: unknown): ContractTemplateItem | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const template =
    typeof o.template === "string" && o.template.trim()
      ? o.template
      : typeof o.notes === "string" && o.notes.trim()
      ? `<p>${o.notes}</p>`
      : "";
  if (!template && !o.contractId) return null;
  return {
    contractId: Number(o.contractId ?? 1),
    template:
      template ||
      `<h3>${String(o.contractNumber ?? "Contract Agreement")}</h3><p>Party: ${String(
        o.partyName ?? "LODBOD Partner"
      )}</p>`,
    contractNumber: typeof o.contractNumber === "string" ? o.contractNumber : undefined,
    partyName: typeof o.partyName === "string" ? o.partyName : undefined,
    updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : undefined,
  };
}

export function ContractsListView() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<ContractTabKey>("shipper");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [contractItem, setContractItem] = useState<ContractTemplateItem | null>(null);

  const fetchTabContract = useCallback(async (tab: ContractTabKey) => {
    try {
      const res = await bffProxy<unknown>("order/contract", {
        query: { type: tab },
      });
      if (!res.success) {
        return {
          item: null,
          errorMsg: res.error?.message ?? "Failed to load contract.",
        };
      }
      if (!res.data) return { item: null, errorMsg: null };

      const list = unwrapList<Record<string, unknown>>(res.data, [
        "items",
        "contracts",
        "data",
      ]);

      const wantedType = tab === "shipper" ? "SHIPPER" : "VEHICLE_OWNER";
      const typedMatch =
        list.find(
          (item) =>
            String(item.contractType ?? item.type ?? "")
              .toUpperCase()
              .replace(/-/g, "_") === wantedType
        ) ?? null;

      const singleObj =
        !typedMatch && !Array.isArray(res.data) && typeof res.data === "object"
          ? (() => {
              const o = res.data as Record<string, unknown>;
              const ct = String(o.contractType ?? o.type ?? "")
                .toUpperCase()
                .replace(/-/g, "_");
              return !ct || ct === wantedType ? o : null;
            })()
          : null;

      return { item: normalizeContractItem(typedMatch ?? singleObj), errorMsg: null };
    } catch (err) {
      return {
        item: null,
        errorMsg: err instanceof Error ? err.message : "Failed to load contract.",
      };
    }
  }, []);

  const reloadTab = useCallback(() => {
    setLoading(true);
    fetchTabContract(activeTab)
      .then((res) => {
        setErrorMsg(res.errorMsg);
        if (res.errorMsg) message.error(res.errorMsg);
        setContractItem(res.item);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [activeTab, fetchTabContract]);

  useEffect(() => {
    let active = true;
    fetchTabContract(activeTab)
      .then((res) => {
        if (!active) return;
        setErrorMsg(res.errorMsg);
        if (res.errorMsg) message.error(res.errorMsg);
        setContractItem(res.item);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeTab, fetchTabContract]);

  const renderContractPanel = () => {
    if (loading) {
      return (
        <Card style={{ borderRadius: 10 }}>
          <Skeleton active paragraph={{ rows: 8 }} />
        </Card>
      );
    }

    if (!contractItem) {
      return (
        <Card style={{ borderRadius: 10 }}>
          <EmptyState
            title="You don't have any contract yet"
            description={`Create a ${
              activeTab === "shipper" ? "Shipper" : "Vehicle Owner"
            } contract template with dynamic clauses.`}
            actionLabel="Generate New Contract"
            onAction={() => router.push(`/add/contract/${activeTab}`)}
          />
        </Card>
      );
    }

    return (
      <Card
        style={{ borderRadius: 10 }}
        title={
          <Space>
            <Typography.Text strong>
              {activeTab === "shipper" ? "Shipper Contract" : "Vehicle Owner Contract"}
            </Typography.Text>
            {contractItem.contractNumber && (
              <Typography.Text type="secondary">
                ({contractItem.contractNumber})
              </Typography.Text>
            )}
          </Space>
        }
        extra={
          <Button
            type="primary"
            icon={<EditOutlined />}
            onClick={() => router.push(`/add/contract/${activeTab}`)}
          >
            Edit
          </Button>
        }
      >
        <div
          style={{
            border: `1px solid ${color.BORDER_GREY}`,
            borderRadius: 10,
            overflow: "hidden",
          }}
        >
          <RichTextEditor value={contractItem.template} readOnly height={420} />
        </div>
      </Card>
    );
  };

  return (
    <div>
      <PageHeader
        title="Contract"
        subtitle="Customize Contract for Shipper, Vehicle Owner and Vehicle"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Contract" }]}
        extra={
          <Space wrap>
            <Button icon={<FileTextOutlined />} onClick={() => router.push("/digital-contract")}>
              Digital Contract
            </Button>
            <Button onClick={() => router.push("/fixed-vehicle-contract")}>
              Fixed Vehicle Contract
            </Button>
            <Button onClick={() => router.push("/variable-vehicle-contract")}>
              Variable Vehicle Contract
            </Button>
            <Button
              type="primary"
              icon={contractItem ? <EditOutlined /> : <PlusOutlined />}
              onClick={() => router.push(`/add/contract/${activeTab}`)}
            >
              {contractItem ? "Edit" : "+ Generate Contract"}
            </Button>
          </Space>
        }
      />

      {errorMsg && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message="Unable to load contract"
          description={errorMsg}
          action={
            <Button size="small" onClick={reloadTab}>
              Retry
            </Button>
          }
        />
      )}

      <Tabs
        activeKey={activeTab}
        onChange={(k) => {
          setLoading(true);
          setActiveTab(k as ContractTabKey);
        }}
        items={[
          {
            key: "shipper",
            label: "Shipper Contract",
            children: renderContractPanel(),
          },
          {
            key: "vehicle-owner",
            label: "Vehicle Owner Contract",
            children: renderContractPanel(),
          },
        ]}
      />
    </div>
  );
}

export default ContractsListView;
