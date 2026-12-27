"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircleOutlined,
  StopOutlined } from "@ant-design/icons";
import { Button,
  Card,
  Descriptions,
  Skeleton,
  Space,
  Tag,
  Typography,
} from "antd";
import { useRouter } from "next/navigation";
import type { ContractDto } from "@/core/contracts/domain";
import EmptyState from "@/features/shared/components/EmptyState";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { appMessage as message } from "@/core/theme/feedback";

export function ContractDetailsView({ id }: { id: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [contract, setContract] = useState<ContractDto | null>(null);
  const [updating, setUpdating] = useState(false);

  const fetchContract = useCallback(async () => {
    const res = await bffProxy<ContractDto>(`order/contract/${id}`);
    return res.success && res.data ? res.data : null;
  }, [id]);

  const loadContract = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchContract();
      setContract(data);
    } finally {
      setLoading(false);
    }
  }, [fetchContract]);

  useEffect(() => {
    let active = true;
    fetchContract()
      .then((data) => {
        if (active) setContract(data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchContract]);

  const updateStatus = async (status: "ACTIVE" | "TERMINATED") => {
    if (!contract) return;
    setUpdating(true);
    try {
      const res = await bffProxy("order/contract", {
        method: "POST",
        body: { contractId: contract.contractId, status },
      });
      if (res.success) {
        message.success(`Contract marked as ${status}.`);
        await loadContract();
      } else {
        message.error(res.error?.message ?? "Failed to update contract status.");
      }
    } finally {
      setUpdating(false);
    }
  };

  if (loading) {
    return (
      <Card style={{ borderRadius: 10 }}>
        <Skeleton active paragraph={{ rows: 6 }} />
      </Card>
    );
  }

  if (!contract) {
    return (
      <EmptyState
        title="Contract not found"
        description={`No contract record matched ID ${id}.`}
        actionLabel="Back to Contracts"
        onAction={() => router.push("/contract")}
      />
    );
  }

  return (
    <div>
      <PageHeader
        title={`Contract ${contract.contractNumber}`}
        subtitle={`Party: ${contract.partyName}`}
        backHref="/contract"
        breadcrumbs={[
          { title: "Contracts", href: "/contract" },
          { title: contract.contractNumber },
        ]}
        extra={
          <Space>
            <StatusTag status={contract.status} />
            {contract.status !== "ACTIVE" ? (
              <Button
                type="primary"
                icon={<CheckCircleOutlined />}
                loading={updating}
                onClick={() => updateStatus("ACTIVE")}
              >
                Activate
              </Button>
            ) : (
              <Button
                danger
                icon={<StopOutlined />}
                loading={updating}
                onClick={() => updateStatus("TERMINATED")}
              >
                Terminate
              </Button>
            )}
          </Space>
        }
      />

      <Card style={{ borderRadius: 10 }}>
        <Descriptions bordered column={{ xs: 1, sm: 2 }} size="small">
          <Descriptions.Item label="Contract Number">
            <Typography.Text strong>{contract.contractNumber}</Typography.Text>
          </Descriptions.Item>
          <Descriptions.Item label="Contract Type">
            <Tag color="blue">{contract.contractType.replace(/_/g, " ")}</Tag>
          </Descriptions.Item>
          <Descriptions.Item label="Contracting Party">{contract.partyName}</Descriptions.Item>
          <Descriptions.Item label="Status">
            <StatusTag status={contract.status} />
          </Descriptions.Item>
          <Descriptions.Item label="Start Date">{contract.startDate}</Descriptions.Item>
          <Descriptions.Item label="End Date">{contract.endDate}</Descriptions.Item>
          <Descriptions.Item label="Allocated Vehicles">
            {contract.totalVehicles ?? "—"}
          </Descriptions.Item>
          <Descriptions.Item label="Rate">
            {contract.rateAmount
              ? `NPR ${contract.rateAmount.toLocaleString()} (${contract.rateUnit ?? "Fixed"})`
              : "—"}
          </Descriptions.Item>
          <Descriptions.Item label="Notes" span={{ xs: 1, sm: 2 }}>
            {contract.notes || "No additional notes."}
          </Descriptions.Item>
        </Descriptions>
      </Card>
    </div>
  );
}

export default ContractDetailsView;
