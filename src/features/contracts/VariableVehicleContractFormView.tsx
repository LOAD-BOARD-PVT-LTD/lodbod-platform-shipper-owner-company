"use client";

import React, { useEffect, useState } from "react";
import { SaveOutlined } from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Col,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Spin,
} from "antd";
import dayjs from "dayjs";
import { useRouter, useSearchParams } from "next/navigation";
import type { ContractDto, VehicleType } from "@/core/contracts/domain";
import NepaliDateInput from "@/features/shared/components/NepaliDateInput";
import PageHeader from "@/features/shared/components/PageHeader";
import { normalizeVehicleType } from "@/features/fleet/api/fleetNormalizers";
import { unwrapList } from "@/features/users-roles/utils";
import { bffFetch, bffProxy } from "@/features/shared/utils/bffClient";
import RichTextEditor from "./RichTextEditor";
import { appMessage as message } from "@/core/theme/feedback";

const VARIABLE_TAGS = [
  "vehicle_number",
  "vehicle_type",
  "vehicle_plate_type",
  "contract_start_date",
  "contract_end_date",
];

export function VariableVehicleContractFormView({ mode }: { mode: "add" | "edit" }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const idParam = searchParams.get("id");

  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [vehicleTypes, setVehicleTypes] = useState<VehicleType[]>([]);
  const [activeContractId, setActiveContractId] = useState<number | null>(
    idParam ? Number(idParam) : null
  );
  const [missingIdFallback, setMissingIdFallback] = useState(false);

  const [startDate, setStartDate] = useState<string | null>(dayjs().format("YYYY-MM-DD"));
  const [endDate, setEndDate] = useState<string | null>(
    dayjs().add(1, "year").format("YYYY-MM-DD")
  );
  const [template, setTemplate] = useState<string>(
    "<h3>Variable Vehicle Supply Agreement</h3><p>Vehicle type {{vehicle_type}} allocated under variable demand terms from {{contract_start_date}} to {{contract_end_date}}.</p>"
  );

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [vtRes, contractsRes] = await Promise.all([
          bffFetch<VehicleType[]>("reference/vehicle-types"),
          mode === "edit"
            ? bffProxy<ContractDto[]>("order/contract", { query: { page: 1, limit: 100 } })
            : Promise.resolve(null),
        ]);

        if (!active) return;

        const vtList =
          vtRes.success && vtRes.data
            ? unwrapList<unknown>(vtRes.data, ["items", "vehicleTypes", "data"]).map(
                normalizeVehicleType
              )
            : [];
        if (vtList.length > 0) {
          setVehicleTypes(vtList);
        }

        const contractList =
          mode === "edit" && contractsRes?.success && contractsRes.data
            ? unwrapList<ContractDto>(contractsRes.data, ["items", "contracts", "data"])
            : [];
        if (mode === "edit" && contractList.length > 0) {
          const varList = contractList.filter(
            (c) => c.contractType === "VARIABLE_VEHICLE"
          );
          let target: ContractDto | undefined;
          if (idParam) {
            target =
              varList.find((c) => String(c.contractId) === idParam) ??
              contractList.find((c) => String(c.contractId) === idParam);
          } else {
            // Graceful fallback if ?id= is omitted
            target = varList[0] ?? contractList[0];
            setMissingIdFallback(true);
          }

          if (target) {
            setActiveContractId(target.contractId);
            setStartDate(target.startDate);
            setEndDate(target.endDate);
            form.setFieldsValue({
              partyName: target.partyName,
              vehicleTypeId: vtList[0]?.vehicleTypeId ?? 1,
              totalVehicles: target.totalVehicles ?? 3,
              rateAmount: target.rateAmount ?? 45,
              rateUnit: target.rateUnit ?? "Per Km",
            });
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [mode, idParam, form]);

  const handleSave = async (values: {
    partyName: string;
    vehicleTypeId: number;
    totalVehicles: number;
    rateAmount?: number;
    rateUnit?: string;
  }) => {
    if (!startDate || !endDate) {
      message.error("Contract start and end dates are required.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        contractType: "VARIABLE_VEHICLE" as const,
        partyName: values.partyName,
        vehicleTypeId: values.vehicleTypeId,
        totalVehicles: values.totalVehicles,
        rateAmount: values.rateAmount,
        rateUnit: values.rateUnit ?? "Per Km",
        startDate,
        endDate,
        template,
      };

      const res = await bffProxy("order/contract", {
        method: "POST",
        body:
          mode === "edit" && activeContractId
            ? { ...payload, contractId: Number(activeContractId) }
            : payload,
      });

      if (res.success) {
        message.success(
          mode === "edit"
            ? "Variable vehicle contract updated."
            : "Variable vehicle contract created."
        );
        router.push("/variable-vehicle-contract");
      } else {
        message.error(res.error?.message ?? "Failed to save variable vehicle contract.");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={
          mode === "edit"
            ? "Edit Variable Vehicle Contract"
            : "Add Variable Vehicle Contract"
        }
        subtitle="Define contract name, vehicle type, fleet quantity, tariff unit, and clauses."
        backHref="/variable-vehicle-contract"
        breadcrumbs={[
          { title: "Variable Vehicle Contracts", href: "/variable-vehicle-contract" },
          { title: mode === "edit" ? "Edit" : "Create" },
        ]}
      />

      {missingIdFallback && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="No contract ID query parameter provided"
          description="Showing the latest available variable vehicle contract for editing."
        />
      )}

      <Spin spinning={loading}><Card style={{ borderRadius: 10 }}>
        <Form
          form={form}
          layout="vertical"
          onFinish={handleSave}
          initialValues={{
            partyName: "Sagarmatha Logistics",
            totalVehicles: 3,
            rateAmount: 45,
            rateUnit: "Per Km",
          }}
        >
          <Row gutter={16}>
            <Col xs={24} md={10}>
              <Form.Item
                name="partyName"
                label="Contract Name / Party"
                rules={[{ required: true, message: "Contract name is required" }]}
              >
                <Input placeholder="e.g., Sagarmatha Logistics Corridor Contract" />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item
                name="vehicleTypeId"
                label="Vehicle Type"
                rules={[{ required: true, message: "Vehicle type is required" }]}
              >
                <Select
                  showSearch
                  placeholder="Select vehicle type"
                  options={vehicleTypes.map((vt) => ({
                    value: vt.vehicleTypeId,
                    label: vt.name,
                  }))}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={6}>
              <Form.Item
                name="totalVehicles"
                label="Total Vehicles"
                rules={[{ required: true, message: "Total vehicles is required" }]}
              >
                <InputNumber style={{ width: "100%" }} min={1} />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col xs={12} md={6}>
              <Form.Item name="rateAmount" label="Tariff Rate (NPR)">
                <InputNumber style={{ width: "100%" }} min={1} />
              </Form.Item>
            </Col>
            <Col xs={12} md={6}>
              <Form.Item name="rateUnit" label="Rate Unit">
                <Select
                  options={[
                    { value: "Per Km", label: "Per Km" },
                    { value: "Per Trip", label: "Per Trip" },
                    { value: "Per Ton", label: "Per Ton" },
                  ]}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={6}>
              <Form.Item label="Start Date (AD/BS)" required>
                <NepaliDateInput value={startDate} onChange={(ad) => setStartDate(ad)} />
              </Form.Item>
            </Col>
            <Col xs={24} md={6}>
              <Form.Item label="End Date (AD/BS)" required>
                <NepaliDateInput value={endDate} onChange={(ad) => setEndDate(ad)} />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item label="Contract Template" required>
            <RichTextEditor
              value={template}
              onChange={setTemplate}
              tags={VARIABLE_TAGS}
              height={320}
            />
          </Form.Item>

          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
            <Space>
              <Button onClick={() => router.push("/variable-vehicle-contract")}>Cancel</Button>
              <Button
                type="primary"
                htmlType="submit"
                icon={<SaveOutlined />}
                loading={saving}
              >
                {mode === "edit" ? "Update Contract" : "Save Contract"}
              </Button>
            </Space>
          </div>
        </Form>
      </Card></Spin>
    </div>
  );
}

export default VariableVehicleContractFormView;
