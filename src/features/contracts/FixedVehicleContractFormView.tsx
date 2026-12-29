"use client";

import React, { useEffect, useState } from "react";
import { SaveOutlined } from "@ant-design/icons";
import {
  Alert,
  Button,
  Card,
  Col,
  Form,
  Row,
  Select,
  Space,
  Spin,
} from "antd";
import dayjs from "dayjs";
import { useRouter, useSearchParams } from "next/navigation";
import type { VehicleDto } from "@/core/contracts/domain";
import { appMessage as message } from "@/core/theme/feedback";
import { normalizeVehicle } from "@/features/fleet/api/fleetNormalizers";
import NepaliDateInput from "@/features/shared/components/NepaliDateInput";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import RichTextEditor from "./RichTextEditor";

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
        const [vehRes, byIdRes, listRes] = await Promise.all([
          bffProxy<unknown>("vehicle", {
            query: {
              page: 1,
              limit: 100,
              ...(mode === "add" ? { contract: false } : {}),
            },
          }),
          mode === "edit" && idParam
            ? bffProxy<unknown>(`order/contract/${idParam}`)
            : Promise.resolve(null),
          mode === "edit"
            ? bffProxy<unknown>("order/contract", {
                query: { type: "fixed-vehicle", page: 1, limit: 100 },
              })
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

        if (mode === "edit") {
          let target: Record<string, unknown> | null =
            byIdRes?.success && byIdRes.data && !Array.isArray(byIdRes.data)
              ? (() => {
                  const obj = byIdRes.data as Record<string, unknown>;
                  const ct = String(obj.contractType ?? obj.type ?? "").toUpperCase();
                  return !ct || ct.includes("FIXED") ? obj : null;
                })()
              : null;

          if (!target && listRes?.success && listRes.data) {
            const list = unwrapList<Record<string, unknown>>(listRes.data, [
              "items",
              "contracts",
              "data",
            ]);
            const fixedList = list.filter((c) => {
              const ct = String(c.contractType ?? c.type ?? "").toUpperCase();
              return !ct || ct.includes("FIXED");
            });
            if (idParam) {
              target =
                fixedList.find((c) => String(c.contractId) === idParam) ?? null;
            } else {
              target = fixedList[0] ?? null;
              setMissingIdFallback(Boolean(target));
            }
          }

          if (target) {
            setActiveContractId(Number(target.contractId ?? idParam ?? 0));
            const sDate = target.contractStartDate ?? target.startDate;
            const eDate = target.contractEndDate ?? target.endDate;
            if (sDate) setStartDate(dayjs(String(sDate)).format("YYYY-MM-DD"));
            if (eDate) setEndDate(dayjs(String(eDate)).format("YYYY-MM-DD"));

            const rawNums = Array.isArray(target.vehicleNumbers)
              ? target.vehicleNumbers.map((id) => Number(id)).filter(Number.isFinite)
              : vehList.slice(0, Number(target.totalVehicles ?? 1)).map((v) => v.vehicleId);

            form.setFieldsValue({
              vehicleNumbers: rawNums,
            });

            if (typeof target.template === "string" && target.template.trim()) {
              setTemplate(target.template);
            } else if (typeof target.notes === "string" && target.notes.trim()) {
              setTemplate(`<p>${target.notes}</p>`);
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

  const handleSave = async (values: { vehicleNumbers: number[] }) => {
    if (!startDate || !endDate) {
      message.error("Contract start and end dates are required.");
      return;
    }
    if (dayjs(endDate).isBefore(dayjs(startDate), "day")) {
      message.error("Contract End Date cannot be earlier than Contract Start Date.");
      return;
    }
    if (!template || template.replace(/<[^>]*>/g, "").trim().length === 0) {
      message.error("Please input digital contract");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        type: "fixed-vehicle",
        contractType: "FIXED_VEHICLE" as const,
        vehicleNumbers: values.vehicleNumbers ?? [],
        totalVehicles: values.vehicleNumbers?.length || 1,
        contractStartDate: dayjs(startDate).toISOString(),
        contractEndDate: dayjs(endDate).toISOString(),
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
        message.success(mode === "edit" ? "Contract Updated" : "Contract Created");
        router.push("/fixed-vehicle-contract");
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
            ? "Edit Fixed Vehicle Contract"
            : "Add Fixed Vehicle Contract"
        }
        subtitle="Select vehicle numbers, contract validity dates, and customize contract terms."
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

      <Spin spinning={loading}>
        <Card style={{ borderRadius: 10 }}>
          <Form form={form} layout="vertical" onFinish={handleSave}>
            <Form.Item
              name="vehicleNumbers"
              label="Vehicle Numbers"
              rules={[
                { required: true, message: "Please select at least one vehicle number" },
              ]}
            >
              <Select
                mode="multiple"
                allowClear
                showSearch
                placeholder="Select vehicle numbers"
                optionFilterProp="label"
                options={vehicles.map((v) => ({
                  value: v.vehicleId,
                  label: `${v.vehicleNumber} (${v.vehicleTypeName ?? v.plateType})`,
                }))}
              />
            </Form.Item>

            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item label="Contract Start Date" required>
                  <NepaliDateInput value={startDate} onChange={(ad) => setStartDate(ad)} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item label="Contract End Date" required>
                  <NepaliDateInput value={endDate} onChange={(ad) => setEndDate(ad)} />
                </Form.Item>
              </Col>
            </Row>

            <Form.Item label="Customize Contract" required>
              <RichTextEditor
                value={template}
                onChange={setTemplate}
                tags={FIXED_TAGS}
                height={340}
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

export default FixedVehicleContractFormView;
