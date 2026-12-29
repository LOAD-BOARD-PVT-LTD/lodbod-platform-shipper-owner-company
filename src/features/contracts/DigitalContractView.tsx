"use client";

import React, { useEffect, useState } from "react";
import { EditOutlined, PlusOutlined } from "@ant-design/icons";
import { Button, Card, Skeleton, Space, Tag, Typography } from "antd";
import { useRouter } from "next/navigation";
import type { DigitalContractDto } from "@/core/contracts/domain";
import EmptyState from "@/features/shared/components/EmptyState";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import { bffProxy } from "@/features/shared/utils/bffClient";
import RichTextEditor from "./RichTextEditor";

export function DigitalContractView() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [contract, setContract] = useState<DigitalContractDto | null>(null);

  useEffect(() => {
    let active = true;
    bffProxy<DigitalContractDto[] | DigitalContractDto>("order/digital-contract")
      .then((res) => {
        if (!active) return;
        if (res.success && res.data) {
          const list = unwrapList<DigitalContractDto>(res.data, ["items", "data"]);
          const first =
            list[0] ??
            (!Array.isArray(res.data) && typeof res.data === "object" && "digitalContractId" in res.data
              ? (res.data as DigitalContractDto)
              : null);
          setContract(first ?? null);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div>
      <PageHeader
        title="Digital Contract"
        subtitle="Manage the platform-wide Digital Freight Carriage & Liability Agreement."
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "Digital Contract" }]}
        extra={
          <Button
            type="primary"
            icon={contract ? <EditOutlined /> : <PlusOutlined />}
            onClick={() => router.push("/add/digital-contract")}
          >
            {contract ? "Edit Digital Contract" : "Generate Digital Contract"}
          </Button>
        }
      />

      {loading ? (
        <Card style={{ borderRadius: 10 }}>
          <Skeleton active paragraph={{ rows: 8 }} />
        </Card>
      ) : contract ? (
        <Card
          style={{ borderRadius: 10 }}
          title={
            <Space wrap>
              <Typography.Text strong>{contract.title}</Typography.Text>
              <Tag color="blue">v{contract.version}</Tag>
              <StatusTag status={contract.isActive ? "ACTIVE" : "INACTIVE"} />
            </Space>
          }
          extra={
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              Updated: {new Date(contract.updatedAt).toLocaleString()}
            </Typography.Text>
          }
        >
          <RichTextEditor value={contract.template} readOnly height={420} />
        </Card>
      ) : (
        <EmptyState
          title="No Digital Contract configured yet"
          description="Create a standard Digital Freight Carriage Agreement template with dynamic tags."
          actionLabel="Generate Digital Contract"
          onAction={() => router.push("/add/digital-contract")}
        />
      )}
    </div>
  );
}

export default DigitalContractView;
