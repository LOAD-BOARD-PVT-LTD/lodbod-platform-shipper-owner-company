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
import type { ContractDto, VehicleDto } from "@/core/contracts/domain";
import NepaliDateInput from "@/features/shared/components/NepaliDateInput";
import PageHeader from "@/features/shared/components/PageHeader";
import { normalizeVehicle } from "@/features/fleet/api/fleetNormalizers";
import { unwrapList } from "@/features/users-roles/utils";
import { bffProxy } from "@/features/shared/utils/bffClient";
import RichTextEditor from "./RichTextEditor";
import { appMessage as message } from "@/core/theme/feedback";

const FIXED_TAGS = [
  "vehicle_number",
  "vehicle_type",
  "vehicle_plate_type",
  "contract_start_date",
  "contract_end_date",
];

export function FixedVehicleContractFormView({ mode }: { mode: "add" | "edit" }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const idParam = searchParams.get("id");

  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [vehicles, setVehicles] = useState<VehicleDto[]>([]);
  const [activeContractId, setActiveContractId] = useState<number | null>(
    idParam ? Number(idParam) : null
  );
  const [missingIdFallback, setMissingIdFallback] = useState(false);

  const [startDate, setStartDate] = useState<string | null>(dayjs().format("YYYY-MM-DD"));
  const [endDate, setEndDate] = useState<string | null>(
    dayjs().add(1, "year").format("YYYY-MM-DD")
  );
  const [template, setTemplate] = useState<string>(
    "<h3>Fixed Vehicle Retainer Agreement</h3><p>Vehicles {{vehicle_number}} assigned from {{contract_start_date}} to {{contract_end_date}}.</p>"
  );

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [vehRes, contractsRes] = await Promise.all([
          bffProxy<VehicleDto[]>("vehicle", { query: { page: 1, limit: 100 } }),
          mode === "edit"
            ? bffProxy<ContractDto[]>("order/contract", { query: { page: 1, limit: 100 } })
            : Promise.resolve(null),
        ]);

        if (!active) return;

        const vehList =
          vehRes.success && vehRes.data
            ? unwrapList<unknown>(vehRes.data, ["items", "vehicles", "data"]).map(
                normalizeVehicle
              )
            : [];
        if (vehList.length > 0) {
          setVehicles(vehList);
        }

        const contractList =
          mode === "edit" && contractsRes?.success && contractsRes.data
            ? unwrapList<ContractDto>(contractsRes.data, ["items", "contracts", "data"])
            : [];
        if (mode === "edit" && contractList.length > 0) {
          const fixedList = contractList.filter(
            (c) => c.contractType === "FIXED_VEHICLE"
          );
          let target: ContractDto | undefined;
          if (idParam) {
            target =
              fixedList.find((c) => String(c.contractId) === idParam) ??
              contractList.find((c) => String(c.contractId) === idParam);
          } else {
            // Graceful fallback when ?id= is omitted
            target = fixedList[0] ?? contractList[0];
            setMissingIdFallback(true);
          }

          if (target) {
            setActiveContractId(target.contractId);
            setStartDate(target.startDate);
            setEndDate(target.endDate);
            form.setFieldsValue({
              partyName: target.partyName,
              rateAmount: target.rateAmount ?? 145000,
              notes: target.notes ?? "",
              vehicleNumbers: vehList.slice(0, target.totalVehicles ?? 1).map((v) => v.vehicleId),
            });
            if (target.notes) {
              setTemplate(
                `<h3>Fixed Vehicle Contract ${target.contractNumber}</h3><p>${target.notes}</p>`
              );
            }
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
    vehicleNumbers: number[];
    rateAmount?: number;
    notes?: string;
  }) => {
    if (!startDate || !endDate) {
      message.error("Contract start and end dates are required.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        contractType: "FIXED_VEHICLE" as const,
        partyName: values.partyName,
        startDate,
        endDate,
        totalVehicles: values.vehicleNumbers?.length || 1,
        rateAmount: values.rateAmount,
        rateUnit: "Monthly",
        notes: values.notes,
        vehicleNumbers: values.vehicleNumbers,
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
            ? "Fixed vehicle contract updated."
            : "Fixed vehicle contract created."
        );
        router.push("/fixed-vehicle-contract");
      } else {
        message.error(res.error?.message ?? "Failed to save fixed vehicle contract.");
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
            ? "Edit Fixed Vehicle Contract"
            : "Add Fixed Vehicle Contract"
        }
        subtitle="Assign specific vehicles, contract dates, monthly retainer, and agreement clauses."
        backHref="/fixed-vehicle-contract"
        breadcrumbs={[
          { title: "Fixed Vehicle Contracts", href: "/fixed-vehicle-contract" },
          { title: mode === "edit" ? "Edit" : "Create" },
        ]}
      />

      {missingIdFallback && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 16 }}
          message="No contract ID query parameter provided"
          description="Showing the latest available fixed vehicle contract for editing."
        />
      )}

      <Spin spinning={loading}><Card style={{ borderRadius: 10 }}>
        <Form
          form={form}
          layout="vertical"
          onFinish={handleSave}
          initialValues={{ partyName: "Narayani Freight Carriers", rateAmount: 145000 }}
        >
          <Row gutter={16}>
            <Col xs={24} md={10}>
              <Form.Item
                name="partyName"
                label="Carrier / Party Name"
                rules={[{ required: true, message: "Party name is required" }]}
              >
                <Input placeholder="e.g., Narayani Freight Carriers" />
              </Form.Item>
            </Col>
            <Col xs={24} md={10}>
              <Form.Item
                name="vehicleNumbers"
                label="Assigned Vehicles"
                rules={[{ required: true, message: "Select at least one vehicle" }]}
              >
                <Select
                  mode="multiple"
                  showSearch
                  placeholder="Select vehicle numbers"
                  options={vehicles.map((v) => ({
                    value: v.vehicleId,
                    label: `${v.vehicleNumber} (${v.vehicleTypeName ?? v.plateType})`,
                  }))}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={4}>
              <Form.Item name="rateAmount" label="Monthly Rate (NPR)">
                <InputNumber style={{ width: "100%" }} min={0} step={1000} />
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
              <Form.Item name="notes" label="Notes">
                <Input placeholder="Dedicated corridor notes..." />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item label="Contract Template" required>
            <RichTextEditor
              value={template}
              onChange={setTemplate}
              tags={FIXED_TAGS}
              height={320}
            />
          </Form.Item>

          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
            <Space>
              <Button onClick={() => router.push("/fixed-vehicle-contract")}>Cancel</Button>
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

export default FixedVehicleContractFormView;
