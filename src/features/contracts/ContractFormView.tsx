"use client";

import React, { useState } from "react";
import {
  SaveOutlined } from "@ant-design/icons";
import { Button,
  Card,
  Col,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
} from "antd";
import dayjs from "dayjs";
import { useRouter } from "next/navigation";
import NepaliDateInput from "@/features/shared/components/NepaliDateInput";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import RichTextEditor from "./RichTextEditor";
import { appMessage as message } from "@/core/theme/feedback";

const CONTRACT_TAGS = [
  "shipper_name",
  "vehicle_owner_name",
  "shipper_address",
  "vehicle_owner_address",
  "shipper_contact_number",
  "vehicle_owner_contact_number",
  "contract_start_date",
  "contract_end_date",
];

function normalizeContractType(
  rawType: string
): "SHIPPER" | "VEHICLE_OWNER" | "FIXED_VEHICLE" | "VARIABLE_VEHICLE" {
  const upper = rawType.toUpperCase().replace(/-/g, "_");
  if (upper.includes("OWNER")) return "VEHICLE_OWNER";
  if (upper.includes("FIXED")) return "FIXED_VEHICLE";
  if (upper.includes("VARIABLE")) return "VARIABLE_VEHICLE";
  return "SHIPPER";
}

export function ContractFormView({ type }: { type: string }) {
  const router = useRouter();
  const [form] = Form.useForm();
  const normalizedType = normalizeContractType(type);

  const [startDate, setStartDate] = useState<string | null>(dayjs().format("YYYY-MM-DD"));
  const [endDate, setEndDate] = useState<string | null>(
    dayjs().add(1, "year").format("YYYY-MM-DD")
  );
  const [template, setTemplate] = useState<string>(
    `<h3>LODBOD ${normalizedType.replace(/_/g, " ")} Agreement</h3><p>Entered between {{shipper_name}} and {{vehicle_owner_name}} effective {{contract_start_date}} through {{contract_end_date}}.</p>`
  );
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (values: {
    partyName: string;
    totalVehicles?: number;
    rateAmount?: number;
    rateUnit?: string;
    notes?: string;
  }) => {
    if (!startDate || !endDate) {
      message.error("Start and End dates are required.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await bffProxy("order/contract", {
        method: "POST",
        body: {
          contractType: normalizedType,
          partyName: values.partyName,
          startDate,
          endDate,
          totalVehicles: values.totalVehicles,
          rateAmount: values.rateAmount,
          rateUnit: values.rateUnit,
          notes: values.notes,
          template,
        },
      });
      if (res.success) {
        message.success("Contract generated successfully.");
        router.push("/contract");
      } else {
        message.error(res.error?.message ?? "Failed to generate contract.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={`Generate ${normalizedType.replace(/_/g, " ")} Contract`}
        subtitle="Configure contracting party terms, dates, rate schedule, and legal clauses."
        backHref="/contract"
        breadcrumbs={[
          { title: "Contracts", href: "/contract" },
          { title: "Generate Contract" },
        ]}
      />

      <Card style={{ borderRadius: 10 }}>
        <Form
          form={form}
          layout="vertical"
          onFinish={handleSubmit}
          initialValues={{ rateUnit: "Per Trip", totalVehicles: 2, rateAmount: 65000 }}
        >
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                name="partyName"
                label="Contracting Party Name"
                rules={[{ required: true, message: "Party name is required" }]}
              >
                <Input placeholder="e.g., Himalayan Cement & Steel Distributors" />
              </Form.Item>
            </Col>
            <Col xs={12} md={6}>
              <Form.Item name="rateAmount" label="Contract Rate (NPR)">
                <InputNumber style={{ width: "100%" }} min={0} step={500} />
              </Form.Item>
            </Col>
            <Col xs={12} md={6}>
              <Form.Item name="rateUnit" label="Rate Unit">
                <Select
                  options={[
                    { value: "Per Trip", label: "Per Trip" },
                    { value: "Monthly", label: "Monthly" },
                    { value: "Per Km", label: "Per Km" },
                    { value: "Per Ton", label: "Per Ton" },
                  ]}
                />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col xs={24} md={8}>
              <Form.Item label="Contract Start Date (AD/BS)" required>
                <NepaliDateInput value={startDate} onChange={(ad) => setStartDate(ad)} />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item label="Contract End Date (AD/BS)" required>
                <NepaliDateInput value={endDate} onChange={(ad) => setEndDate(ad)} />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item name="totalVehicles" label="Allocated Vehicles">
                <InputNumber style={{ width: "100%" }} min={1} />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item name="notes" label="Notes">
            <Input placeholder="Corridor or SLA notes..." />
          </Form.Item>

          <Form.Item label="Contract Template" required>
            <RichTextEditor
              value={template}
              onChange={setTemplate}
              tags={CONTRACT_TAGS}
              height={320}
            />
          </Form.Item>

          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
            <Space>
              <Button onClick={() => router.push("/contract")}>Cancel</Button>
              <Button
                type="primary"
                htmlType="submit"
                icon={<SaveOutlined />}
                loading={submitting}
              >
                Save Contract
              </Button>
            </Space>
          </div>
        </Form>
      </Card>
    </div>
  );
}

export default ContractFormView;
