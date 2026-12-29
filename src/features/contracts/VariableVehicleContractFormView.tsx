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
import { useRouter, useSearchParams } from "next/navigation";
import type { VehicleType } from "@/core/contracts/domain";
import { appMessage as message } from "@/core/theme/feedback";
import { normalizeVehicleType } from "@/features/fleet/api/fleetNormalizers";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffFetch, bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import RichTextEditor from "./RichTextEditor";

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

  const [template, setTemplate] = useState<string>(
    "<h3>Variable Vehicle Supply Agreement</h3><p>Vehicle type {{vehicle_type}} allocated under variable demand terms.</p>"
  );

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [vtProxyRes, vtRefRes, byIdRes, listRes] = await Promise.all([
          bffProxy<unknown>("order/vehicle-types"),
          bffFetch<unknown>("reference/vehicle-types"),
          mode === "edit" && idParam
            ? bffProxy<unknown>(`order/contract/${idParam}`)
            : Promise.resolve(null),
          mode === "edit"
            ? bffProxy<unknown>("order/contract", {
                query: { type: "variable-vehicle", page: 1, limit: 100 },
              })
            : Promise.resolve(null),
        ]);

        if (!active) return;

        const vtSource =
          vtProxyRes.success && vtProxyRes.data
            ? vtProxyRes.data
            : vtRefRes.success && vtRefRes.data
            ? vtRefRes.data
            : null;
        const vtList = vtSource
          ? unwrapList<unknown>(vtSource, ["vehicleTypes", "items", "data"]).map(
              normalizeVehicleType
            )
          : [];
        if (vtList.length > 0) {
          setVehicleTypes(vtList);
        }

        if (mode === "edit") {
          let target: Record<string, unknown> | null =
            byIdRes?.success && byIdRes.data && !Array.isArray(byIdRes.data)
              ? (() => {
                  const obj = byIdRes.data as Record<string, unknown>;
                  const ct = String(obj.contractType ?? obj.type ?? "").toUpperCase();
                  return !ct || ct.includes("VARIABLE") ? obj : null;
                })()
              : null;

          if (!target && listRes?.success && listRes.data) {
            const list = unwrapList<Record<string, unknown>>(listRes.data, [
              "items",
              "contracts",
              "data",
            ]);
            const varList = list.filter((c) => {
              const ct = String(c.contractType ?? c.type ?? "").toUpperCase();
              return !ct || ct.includes("VARIABLE");
            });
            if (idParam) {
              target =
                varList.find((c) => String(c.contractId) === idParam) ?? null;
            } else {
              target = varList[0] ?? null;
              setMissingIdFallback(Boolean(target));
            }
          }

          if (target) {
            setActiveContractId(Number(target.contractId ?? idParam ?? 0));
            form.setFieldsValue({
              contractName: String(
                target.contractName ?? target.partyName ?? ""
              ),
              vehicleType: target.vehicleType
                ? Number(target.vehicleType)
                : vtList[0]?.vehicleTypeId ?? undefined,
              numberOfVehicle: Number(
                target.numberOfVehicle ?? target.totalVehicles ?? 1
              ),
            });
            if (typeof target.template === "string" && target.template.trim()) {
              setTemplate(target.template);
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
    contractName: string;
    vehicleType: number;
    numberOfVehicle: number;
  }) => {
    if (!template || template.replace(/<[^>]*>/g, "").trim().length === 0) {
      message.error("Please input digital contract");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        type: "variable-vehicle",
        contractType: "VARIABLE_VEHICLE" as const,
        contractName: values.contractName,
        partyName: values.contractName,
        vehicleType: values.vehicleType,
        vehicleTypeId: values.vehicleType,
        numberOfVehicle: values.numberOfVehicle,
        totalVehicles: values.numberOfVehicle,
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
        message.success(mode === "edit" ? "Contract Updated" : "Contract Created");
        router.push("/variable-vehicle-contract");
      } else {
        message.error(res.error?.message ?? "Unable to save contract, Please try again!");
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
        subtitle="Define contract name, vehicle type, total vehicles, and customize contract terms."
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

      <Spin spinning={loading}>
        <Card style={{ borderRadius: 10 }}>
          <Form form={form} layout="vertical" onFinish={handleSave}>
            <Row gutter={16}>
              <Col span={24}>
                <Form.Item
                  name="contractName"
                  label="Contract Name"
                  rules={[{ required: true, message: "Please enter contract name" }]}
                >
                  <Input placeholder="Enter contract name" />
                </Form.Item>
              </Col>
            </Row>

            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item
                  name="vehicleType"
                  label="Vehicle Type"
                  rules={[{ required: true, message: "Please select vehicle type" }]}
                >
                  <Select
                    showSearch
                    allowClear
                    placeholder="Select vehicle type"
                    optionFilterProp="label"
                    options={vehicleTypes.map((vt) => ({
                      value: vt.vehicleTypeId,
                      label: vt.name,
                    }))}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name="numberOfVehicle"
                  label="Total Number of Vehicle"
                  rules={[
                    { required: true, message: "Please enter total number of vehicle" },
                  ]}
                >
                  <InputNumber
                    min={1}
                    style={{ width: "100%" }}
                    placeholder="Enter total number of vehicle"
                  />
                </Form.Item>
              </Col>
            </Row>

            <Form.Item label="Customize Contract" required>
              <RichTextEditor
                value={template}
                onChange={setTemplate}
                tags={VARIABLE_TAGS}
                height={340}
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
                  {mode === "edit" ? "Update" : "Save"}
                </Button>
              </Space>
            </div>
          </Form>
        </Card>
      </Spin>
    </div>
  );
}

export default VariableVehicleContractFormView;
