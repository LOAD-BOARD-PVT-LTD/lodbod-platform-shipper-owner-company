"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  EditOutlined,
  EyeOutlined,
  FacebookOutlined,
  InstagramOutlined,
  LinkedinOutlined,
  YoutubeOutlined,
} from "@ant-design/icons";
import {
  Button,
  Card,
  Col,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Row,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useRouter } from "next/navigation";
import type { SubscriptionPlanDto } from "@/core/contracts/domain";
import { appMessage as message } from "@/core/theme/feedback";
import {
  DEFAULT_PAYMENT_PARTNERS,
  type PaymentPartnerConfig,
} from "@/features/billing-refunds/PaymentCommissionDetailView";
import {
  normalizePaymentPartner,
  normalizeSubscriptionPlan,
} from "@/features/billing-refunds/billingNormalizers";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatDateOnly, unwrapList } from "@/features/users-roles/utils";

/* ─── 8. Transaction Fee ─────────────────────────────────────────────────── */

interface DistanceRuleRow {
  id: number;
  minDistance: number;
  maxDistance: number;
  fee: number;
}

interface VehicleTypeRuleRow {
  id: number;
  vehicleTypeId: number;
  vehicleTypeName: string;
  rule: string;
  adjustment: number;
  adjustmentUnit: "percentage" | "number";
  minLimit: number;
  maxLimit: number;
}

function unwrapInnerObj(payload: unknown): Record<string, unknown> {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return {};
  const obj = payload as Record<string, unknown>;
  if (obj.data && typeof obj.data === "object" && !Array.isArray(obj.data)) {
    return obj.data as Record<string, unknown>;
  }
  return obj;
}

export function TransactionFeeTab() {
  const [taxRate, setTaxRate] = useState<number>(13);
  const [taxable, setTaxable] = useState<boolean>(true);
  const [taxModified, setTaxModified] = useState(false);
  const [ruleActive, setRuleActive] = useState<boolean>(true);
  const [distanceRules, setDistanceRules] = useState<DistanceRuleRow[]>([]);
  const [percentageFee, setPercentageFee] = useState<number>(2.5);
  const [incrementalFee, setIncrementalFee] = useState<number>(50);
  const [vehicleRules, setVehicleRules] = useState<VehicleTypeRuleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingTax, setSavingTax] = useState(false);

  const [distModalOpen, setDistModalOpen] = useState(false);
  const [editLastDistOpen, setEditLastDistOpen] = useState(false);
  const [pctModalOpen, setPctModalOpen] = useState(false);
  const [incModalOpen, setIncModalOpen] = useState(false);
  const [adjModalRowId, setAdjModalRowId] = useState<number | null>(null);
  const [adjUnitDraft, setAdjUnitDraft] = useState<"percentage" | "number">("percentage");
  const [distForm] = Form.useForm();
  const [editDistForm] = Form.useForm();
  const [pctForm] = Form.useForm();
  const [incForm] = Form.useForm();
  const [adjForm] = Form.useForm();

  const load = useCallback(async () => {
    try {
      const [taxRes, statusRes, distRes, pctRes, incRes, vtRes] = await Promise.all([
        bffProxy<Record<string, unknown>>("payment/tax-rate"),
        bffProxy<unknown>("rule/status"),
        bffProxy<unknown>("rule/distance-based"),
        bffProxy<unknown>("rule/percentage-based"),
        bffProxy<unknown>("rule/incremental-based"),
        bffProxy<unknown>("rule/vehicle-type"),
      ]);

      if (taxRes.success && taxRes.data) {
        const taxObj = unwrapInnerObj(taxRes.data);
        setTaxRate(Number(taxObj.rate ?? taxObj.taxRatePercent ?? 13));
        setTaxable(taxObj.taxable !== undefined ? Boolean(taxObj.taxable) : true);
      }
      if (statusRes.success && statusRes.data) {
        const statusList = unwrapList<Record<string, unknown>>(statusRes.data, [
          "ruleStatus",
          "statuses",
          "rules",
          "items",
          "data",
        ]);
        const found = statusList.find(
          (x) => String(x.title ?? "") === "transaction_fee_rule"
        );
        if (found) {
          setRuleActive(Boolean(found.isActive));
        } else {
          const statusObj = unwrapInnerObj(statusRes.data);
          if (statusObj.isActive !== undefined) {
            setRuleActive(Boolean(statusObj.isActive));
          } else if (statusObj.activeRule !== undefined) {
            setRuleActive(Boolean(statusObj.activeRule));
          }
        }
      }
      if (distRes.success && distRes.data) {
        const list = unwrapList<Record<string, unknown>>(distRes.data, ["rules", "items", "data"]);
        setDistanceRules(
          list.map((r, idx) => ({
            id: Number(r.id ?? idx + 1),
            minDistance: Number(r.minDistance ?? r.minKm ?? 0),
            maxDistance: Number(r.maxDistance ?? r.maxKm ?? 100),
            fee: Number(r.fee ?? 500),
          }))
        );
      }
      if (pctRes.success && pctRes.data) {
        const list = unwrapList<Record<string, unknown>>(pctRes.data, ["rules", "items", "data"]);
        if (list[0]) {
          setPercentageFee(Number(list[0].feePercentage ?? list[0].percentage ?? 2.5));
        } else {
          const obj = unwrapInnerObj(pctRes.data);
          setPercentageFee(Number(obj.feePercentage ?? obj.percentage ?? 2.5));
        }
      }
      if (incRes.success && incRes.data) {
        const list = unwrapList<Record<string, unknown>>(incRes.data, ["rules", "items", "data"]);
        if (list[0]) {
          setIncrementalFee(Number(list[0].perTonPerKm ?? list[0].incrementFee ?? 50));
        }
      }
      if (vtRes.success && vtRes.data) {
        const vtInner = unwrapInnerObj(vtRes.data);
        const nestedPolicyRules = (
          (vtInner.transactionFeePolicies as Record<string, unknown> | undefined)
            ?.vehicleTypeBased as Record<string, unknown> | undefined
        )?.rules;
        const list = Array.isArray(nestedPolicyRules)
          ? (nestedPolicyRules as Array<Record<string, unknown>>)
          : unwrapList<Record<string, unknown>>(vtRes.data, ["rules", "items", "data"]);
        setVehicleRules(
          list.map((r, idx) => ({
            id: Number(r.id ?? r.vehicleTypeId ?? idx + 1),
            vehicleTypeId: Number(r.vehicleTypeId ?? idx + 1),
            vehicleTypeName: String(r.vehicleTypeName ?? `Type ${idx + 1}`),
            rule: String(r.rule ?? r.applicableRule ?? "distance_based").toLowerCase(),
            adjustment: Number(r.adjustment ?? 0),
            adjustmentUnit:
              String(r.adjustmentUnit ?? "percentage").toLowerCase() === "number"
                ? "number"
                : "percentage",
            minLimit: Number(r.minLimit ?? 500),
            maxLimit: Number(r.maxLimit ?? 10000),
          }))
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const saveTax = async () => {
    setSavingTax(true);
    try {
      const res = await bffProxy("payment/tax-rate", {
        method: "PUT",
        body: { rate: taxRate, taxable },
      });
      if (res.success) {
        setTaxModified(false);
        message.success("Tax rate updated successfully.");
      } else {
        message.error(res.error?.message ?? "Failed to update tax rate.");
      }
    } finally {
      setSavingTax(false);
    }
  };

  const toggleRuleStatus = async (checked: boolean) => {
    const res = await bffProxy("rule/status", {
      method: "POST",
      body: { title: "transaction_fee_rule", isActive: checked },
    });
    if (res.success) {
      setRuleActive(checked);
      message.success("Transaction fee rule status updated.");
    } else {
      message.error(res.error?.message ?? "Failed to update rule status.");
    }
  };

  const addDistanceRule = async (vals: {
    minDistance: number;
    maxDistance: number;
    fee: number;
  }) => {
    const res = await bffProxy("rule/distance-based", {
      method: "POST",
      body: vals,
    });
    if (res.success) {
      setDistModalOpen(false);
      distForm.resetFields();
      message.success("Distance-based rule saved.");
      await load();
    } else {
      message.error(res.error?.message ?? "Failed to save distance rule.");
    }
  };

  const editLastDistanceRule = async (vals: {
    id?: number;
    minDistance: number;
    maxDistance: number;
    fee: number;
  }) => {
    const res = await bffProxy("rule/distance-based", {
      method: "PUT",
      body: {
        id: vals.id,
        minDistance: Number(vals.minDistance),
        maxDistance: Number(vals.maxDistance),
        fee: Number(vals.fee),
      },
    });
    if (res.success) {
      setEditLastDistOpen(false);
      message.success("Distance-based rule edited successfully.");
      await load();
    } else {
      message.error(res.error?.message ?? "Failed to edit distance rule.");
    }
  };

  const deleteAllDistanceRules = async () => {
    const res = await bffProxy("rule/distance-based", { method: "DELETE" });
    if (res.success) {
      setDistanceRules([]);
      message.success("All distance-based rules deleted.");
    } else {
      message.error(res.error?.message ?? "Failed to delete rules.");
    }
  };

  const savePercentageFee = async (vals: { feePercentage: number }) => {
    const res = await bffProxy("rule/percentage-based", {
      method: "POST",
      body: { feePercentage: Number(vals.feePercentage) },
    });
    if (res.success) {
      setPercentageFee(Number(vals.feePercentage));
      setPctModalOpen(false);
      message.success("Percentage based fee updated.");
    }
  };

  const saveIncrementalFee = async (vals: { perTonPerKm: number }) => {
    const res = await bffProxy("rule/incremental-based", {
      method: "POST",
      body: { perTonPerKm: Number(vals.perTonPerKm) },
    });
    if (res.success) {
      setIncrementalFee(Number(vals.perTonPerKm));
      setIncModalOpen(false);
      message.success("Incremental based fee updated.");
    }
  };

  const saveVehicleTypeSetup = async () => {
    const invalidRow = vehicleRules.find((r) => r.maxLimit <= r.minLimit);
    if (invalidRow) {
      message.error(
        `Max Limit must be greater than Min Limit for ${invalidRow.vehicleTypeName}.`
      );
      return;
    }
    const invalidPct = vehicleRules.find(
      (r) => r.adjustmentUnit === "percentage" && (r.adjustment < -100 || r.adjustment > 100)
    );
    if (invalidPct) {
      message.error(
        `Adjustment percentage must be between -100% and 100% for ${invalidPct.vehicleTypeName}.`
      );
      return;
    }
    const res = await bffProxy("rule/vehicle-type", {
      method: "PUT",
      body: { rules: vehicleRules },
    });
    if (res.success) {
      message.success("Vehicle Type Based Fee Rules saved.");
    } else {
      message.error(res.error?.message ?? "Failed to save vehicle type fee setup.");
    }
  };

  return (
    <Space direction="vertical" size={16} style={{ width: "100%" }}>
      <Row gutter={[16, 16]} justify="end">
        <Col xs={24} lg={14}>
          <Card size="small" style={{ borderRadius: 10 }}>
            <Space wrap size={16}>
              <span>
                Tax Rate (%):{" "}
                <InputNumber
                  min={0}
                  max={100}
                  value={taxRate}
                  onChange={(v) => {
                    setTaxRate(Number(v ?? 0));
                    setTaxModified(true);
                  }}
                />
              </span>
              <span>
                Taxable:{" "}
                <Switch
                  checked={taxable}
                  onChange={(c) => {
                    setTaxable(c);
                    setTaxModified(true);
                  }}
                />
              </span>
              <Button
                type="primary"
                loading={savingTax}
                disabled={!taxModified}
                onClick={() => void saveTax()}
              >
                Save
              </Button>
            </Space>
          </Card>
        </Col>
        <Col xs={24} lg={10}>
          <Card size="small" style={{ borderRadius: 10 }}>
            <Space>
              <span>Transaction Fee Rule Status:</span>
              <Switch checked={ruleActive} onChange={(c) => void toggleRuleStatus(c)} />
            </Space>
          </Card>
        </Col>
      </Row>

      <Card style={{ borderRadius: 10 }}>
        <Tabs
          type="card"
          items={[
            {
              key: "distance",
              label: "Distance Based Fee",
              children: (
                <Table<DistanceRuleRow>
                  rowKey="id"
                  loading={loading}
                  pagination={false}
                  dataSource={distanceRules}
                  title={() => (
                    <div style={{ textAlign: "right" }}>
                      <Space>
                        <Button
                          type="primary"
                          size="small"
                          onClick={() => {
                            const lastMax =
                              distanceRules.length > 0
                                ? distanceRules[distanceRules.length - 1].maxDistance
                                : 0;
                            distForm.setFieldsValue({
                              minDistance: lastMax,
                              maxDistance: lastMax + 100,
                              fee: 500,
                            });
                            setDistModalOpen(true);
                          }}
                        >
                          Add Rule
                        </Button>
                        {distanceRules.length > 0 && (
                          <Button
                            danger
                            type="text"
                            size="small"
                            onClick={() => void deleteAllDistanceRules()}
                          >
                            Delete All Rules
                          </Button>
                        )}
                      </Space>
                    </div>
                  )}
                  columns={[
                    { title: "Min KM", dataIndex: "minDistance", key: "minDistance" },
                    {
                      title: "Max KM",
                      dataIndex: "maxDistance",
                      key: "maxDistance",
                      render: (val: number, record: DistanceRuleRow, index: number) =>
                        index === distanceRules.length - 1
                          ? `more than ${record.minDistance}`
                          : val,
                    },
                    { title: "Fee", dataIndex: "fee", key: "fee" },
                  ]}
                  footer={() =>
                    distanceRules.length > 0 ? (
                      <div style={{ textAlign: "right" }}>
                        <Button
                          type="primary"
                          size="small"
                          onClick={() => {
                            const last = distanceRules[distanceRules.length - 1];
                            editDistForm.setFieldsValue({
                              id: last.id,
                              minDistance: last.minDistance,
                              maxDistance: Math.max(last.maxDistance, last.minDistance + 1),
                              fee: last.fee,
                            });
                            setEditLastDistOpen(true);
                          }}
                        >
                          Edit Last Rule
                        </Button>
                      </div>
                    ) : null
                  }
                />
              ),
            },
            {
              key: "percentage",
              label: "Percentage Based Fee",
              children: (
                <div style={{ maxWidth: 420 }}>
                  <Table<{ id: number; feePercentage: number }>
                    rowKey="id"
                    pagination={false}
                    dataSource={[{ id: 1, feePercentage: percentageFee }]}
                    columns={[
                      {
                        title: "Percentage",
                        dataIndex: "feePercentage",
                        key: "feePercentage",
                        render: (v: number) => `${v}%`,
                      },
                    ]}
                    footer={() => (
                      <div style={{ textAlign: "right" }}>
                        <Button
                          type="primary"
                          size="small"
                          onClick={() => {
                            pctForm.setFieldsValue({ feePercentage: percentageFee });
                            setPctModalOpen(true);
                          }}
                        >
                          Update Percentage
                        </Button>
                      </div>
                    )}
                  />
                </div>
              ),
            },
            {
              key: "incremental",
              label: "Incremental Based Fee",
              children: (
                <div style={{ maxWidth: 420 }}>
                  <Table<{ id: number; perTonPerKm: number }>
                    rowKey="id"
                    pagination={false}
                    dataSource={[{ id: 1, perTonPerKm: incrementalFee }]}
                    columns={[
                      {
                        title: "per ton per km",
                        dataIndex: "perTonPerKm",
                        key: "perTonPerKm",
                      },
                    ]}
                    footer={() => (
                      <div style={{ textAlign: "right" }}>
                        <Button
                          type="primary"
                          size="small"
                          onClick={() => {
                            incForm.setFieldsValue({ perTonPerKm: incrementalFee });
                            setIncModalOpen(true);
                          }}
                        >
                          Update Rate
                        </Button>
                      </div>
                    )}
                  />
                </div>
              ),
            },
          ]}
        />
      </Card>

      <Card
        title="Vehicle Type Based Fee Rules:"
        extra={
          <Button type="primary" onClick={() => void saveVehicleTypeSetup()}>
            Save Setup
          </Button>
        }
        style={{ borderRadius: 10 }}
      >
        <Table<VehicleTypeRuleRow>
          rowKey="id"
          loading={loading}
          pagination={false}
          dataSource={vehicleRules}
          scroll={{ x: 900 }}
          columns={[
            { title: "Vehicle Type", dataIndex: "vehicleTypeName", key: "vehicleTypeName" },
            {
              title: "Applicable Rule",
              key: "rule",
              render: (_, r) => (
                <Select
                  value={r.rule}
                  style={{ width: 180 }}
                  onChange={(val) =>
                    setVehicleRules((prev) =>
                      prev.map((x) => (x.id === r.id ? { ...x, rule: val } : x))
                    )
                  }
                  options={[
                    { label: "Distance Based", value: "distance_based" },
                    { label: "Percentage Based", value: "percentage_based" },
                    { label: "Incremental Based", value: "incremental_based" },
                  ]}
                />
              ),
            },
            {
              title: "Adjustment(+/-/%)",
              key: "adjustment",
              render: (_, r) => (
                <Space>
                  <span>
                    {r.adjustmentUnit === "percentage" ? `${r.adjustment} %` : r.adjustment}
                  </span>
                  <Button
                    type="link"
                    size="small"
                    onClick={() => {
                      setAdjModalRowId(r.id);
                      setAdjUnitDraft(r.adjustmentUnit);
                      adjForm.setFieldsValue({
                        adjustment: r.adjustment,
                        adjustmentUnit: r.adjustmentUnit,
                      });
                    }}
                  >
                    Edit
                  </Button>
                </Space>
              ),
            },
            {
              title: "Min Limit",
              key: "minLimit",
              render: (_, r) => (
                <InputNumber
                  min={0}
                  value={r.minLimit}
                  onChange={(v) =>
                    setVehicleRules((prev) =>
                      prev.map((x) =>
                        x.id === r.id ? { ...x, minLimit: Number(v ?? 0) } : x
                      )
                    )
                  }
                />
              ),
            },
            {
              title: "Max Limit",
              key: "maxLimit",
              render: (_, r) => (
                <Space direction="vertical" size={2}>
                  <InputNumber
                    min={0}
                    status={r.maxLimit <= r.minLimit ? "error" : undefined}
                    value={r.maxLimit}
                    onChange={(v) =>
                      setVehicleRules((prev) =>
                        prev.map((x) =>
                          x.id === r.id ? { ...x, maxLimit: Number(v ?? 0) } : x
                        )
                      )
                    }
                  />
                  {r.maxLimit <= r.minLimit && (
                    <Typography.Text type="danger" style={{ fontSize: 11 }}>
                      Max Limit must be greater than Min Limit!
                    </Typography.Text>
                  )}
                </Space>
              ),
            },
          ]}
        />
      </Card>

      <Modal
        open={distModalOpen}
        title="Add Distance Based Rule"
        onCancel={() => setDistModalOpen(false)}
        footer={null}
      >
        <Form form={distForm} layout="vertical" onFinish={(v) => void addDistanceRule(v)}>
          <Form.Item name="minDistance" label="Min KM" rules={[{ required: true }]}>
            <InputNumber min={0} style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item
            name="maxDistance"
            label="Max KM"
            dependencies={["minDistance"]}
            rules={[
              { required: true, message: "Please enter the maximum distance" },
              ({ getFieldValue }) => ({
                validator(_, value) {
                  const minD = Number(getFieldValue("minDistance") ?? 0);
                  if (value === undefined || Number(value) > minD) {
                    return Promise.resolve();
                  }
                  return Promise.reject(
                    new Error("Max Distance must be greater than Min Distance!")
                  );
                },
              }),
            ]}
          >
            <InputNumber min={1} style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item name="fee" label="Fee" rules={[{ required: true }]}>
            <InputNumber min={0} style={{ width: "100%" }} />
          </Form.Item>
          <Button type="primary" htmlType="submit">
            Save
          </Button>
        </Form>
      </Modal>

      <Modal
        open={editLastDistOpen}
        title="Edit Last Distance Based Rule"
        onCancel={() => setEditLastDistOpen(false)}
        footer={null}
      >
        <Form
          form={editDistForm}
          layout="vertical"
          onFinish={(v) => void editLastDistanceRule(v)}
        >
          <Form.Item name="id" hidden>
            <Input />
          </Form.Item>
          <Form.Item name="minDistance" label="Min KM" rules={[{ required: true }]}>
            <InputNumber min={0} disabled style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item
            name="maxDistance"
            label="Max KM"
            dependencies={["minDistance"]}
            rules={[
              { required: true, message: "Please enter the maximum distance" },
              ({ getFieldValue }) => ({
                validator(_, value) {
                  const minD = Number(getFieldValue("minDistance") ?? 0);
                  if (value === undefined || Number(value) > minD) {
                    return Promise.resolve();
                  }
                  return Promise.reject(
                    new Error("Max Distance must be greater than Min Distance!")
                  );
                },
              }),
            ]}
          >
            <InputNumber min={1} style={{ width: "100%" }} />
          </Form.Item>
          <Form.Item name="fee" label="Fee" rules={[{ required: true }]}>
            <InputNumber min={0} style={{ width: "100%" }} />
          </Form.Item>
          <Button type="primary" htmlType="submit">
            Update
          </Button>
        </Form>
      </Modal>

      <Modal
        open={adjModalRowId !== null}
        title="Edit Adjustment"
        onCancel={() => setAdjModalRowId(null)}
        onOk={() => adjForm.submit()}
      >
        <Form
          form={adjForm}
          layout="vertical"
          onFinish={(vals: { adjustment: number }) => {
            setVehicleRules((prev) =>
              prev.map((x) =>
                x.id === adjModalRowId
                  ? {
                      ...x,
                      adjustment: Number(vals.adjustment ?? 0),
                      adjustmentUnit: adjUnitDraft,
                    }
                  : x
              )
            );
            setAdjModalRowId(null);
          }}
        >
          <Form.Item
            name="adjustment"
            label="Adjustment"
            rules={[
              { required: true, message: "Please input the adjustment value!" },
              {
                validator(_, value) {
                  if (
                    adjUnitDraft === "percentage" &&
                    (Number(value) < -100 || Number(value) > 100)
                  ) {
                    return Promise.reject(
                      new Error("Percentage must be between -100% and 100%")
                    );
                  }
                  return Promise.resolve();
                },
              },
            ]}
          >
            <InputNumber
              min={adjUnitDraft === "percentage" ? -100 : undefined}
              max={adjUnitDraft === "percentage" ? 100 : undefined}
              style={{ width: "100%" }}
            />
          </Form.Item>
          <Form.Item label="Adjustment Unit">
            <Radio.Group
              value={adjUnitDraft}
              onChange={(e) => setAdjUnitDraft(e.target.value)}
            >
              <Radio value="percentage">%</Radio>
              <Radio value="number">Amount</Radio>
            </Radio.Group>
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={pctModalOpen}
        title="Update Percentage Based Fee"
        onCancel={() => setPctModalOpen(false)}
        footer={null}
      >
        <Form form={pctForm} layout="vertical" onFinish={(v) => void savePercentageFee(v)}>
          <Form.Item name="feePercentage" label="Percentage (%)" rules={[{ required: true }]}>
            <InputNumber min={0} max={100} step={0.1} style={{ width: "100%" }} />
          </Form.Item>
          <Button type="primary" htmlType="submit">
            Submit
          </Button>
        </Form>
      </Modal>

      <Modal
        open={incModalOpen}
        title="Update Incremental Based Fee"
        onCancel={() => setIncModalOpen(false)}
        footer={null}
      >
        <Form form={incForm} layout="vertical" onFinish={(v) => void saveIncrementalFee(v)}>
          <Form.Item name="perTonPerKm" label="Per Ton Per KM" rules={[{ required: true }]}>
            <InputNumber min={0.01} step={0.5} style={{ width: "100%" }} />
          </Form.Item>
          <Button type="primary" htmlType="submit">
            Submit
          </Button>
        </Form>
      </Modal>
    </Space>
  );
}

/* ─── 9. Subscription Plans ──────────────────────────────────────────────── */

export function SubscriptionPlansTab({ canUpdate }: { canUpdate: boolean }) {
  const router = useRouter();
  const [plans, setPlans] = useState<SubscriptionPlanDto[]>([]);
  const [allFeatures, setAllFeatures] = useState<Array<{ label: string; value: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [featureModalPlan, setFeatureModalPlan] = useState<SubscriptionPlanDto | null>(null);
  const [selectedFeatures, setSelectedFeatures] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [planRes, featRes] = await Promise.all([
        bffProxy<unknown>("subscription/subscription-plans"),
        bffProxy<unknown>("subscription/plan-features"),
      ]);
      if (planRes.success && planRes.data) {
        setPlans(
          unwrapList<unknown>(planRes.data, ["plans", "items", "data"]).map(
            normalizeSubscriptionPlan
          )
        );
      }
      if (featRes.success && featRes.data) {
        const list = unwrapList<Record<string, unknown>>(featRes.data, [
          "features",
          "items",
          "data",
        ]);
        const options = new Map<string, string>();
        for (const item of list) {
          if (Array.isArray(item.features)) {
            for (const f of item.features) {
              if (typeof f === "string") options.set(f, f);
            }
          } else if (typeof item.featureDescription === "string") {
            options.set(item.featureDescription, item.featureDescription);
          } else if (typeof item.name === "string") {
            options.set(item.name, item.name);
          }
        }
        setAllFeatures(
          Array.from(options.entries()).map(([v, l]) => ({ label: l, value: v }))
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSaveFeatures = async () => {
    if (!featureModalPlan) return;
    setSaving(true);
    try {
      const res = await bffProxy(`subscription/plan-feature/${featureModalPlan.planId}`, {
        method: "PUT",
        body: { planId: featureModalPlan.planId, features: selectedFeatures },
      });
      if (res.success) {
        setPlans((prev) =>
          prev.map((p) =>
            p.planId === featureModalPlan.planId ? { ...p, features: selectedFeatures } : p
          )
        );
        message.success("Plan features updated.");
        setFeatureModalPlan(null);
      } else {
        message.error(res.error?.message ?? "Failed to update plan features.");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title="Subscription Plans" style={{ borderRadius: 10 }}>
      <Table<SubscriptionPlanDto>
        rowKey="planId"
        loading={loading}
        dataSource={plans}
        pagination={false}
        scroll={{ x: 900 }}
        columns={[
          { title: "S.N", key: "sn", width: 65, render: (_, __, i) => i + 1 },
          { title: "Plan", dataIndex: "planName", key: "planName" },
          {
            title: "Feature",
            key: "features",
            render: (_, p) => (
              <Space wrap size={4}>
                {p.features.length > 0
                  ? p.features.map((f) => (
                      <Tag key={f} color="orange">
                        {f}
                      </Tag>
                    ))
                  : "No Features"}
              </Space>
            ),
          },
          {
            title: "Plan Prices",
            key: "prices",
            render: (_, p) =>
              p.planName.toLowerCase() === "basic"
                ? "-"
                : p.prices.map((pr) => `${pr.duration}: Rs. ${pr.price}`).join(" | "),
          },
          {
            title: "Action",
            key: "action",
            width: 240,
            render: (_, p) => (
              <Space size={4}>
                {canUpdate && (
                  <Button
                    type="link"
                    size="small"
                    onClick={() => {
                      setSelectedFeatures(p.features);
                      setFeatureModalPlan(p);
                    }}
                  >
                    Update Feature
                  </Button>
                )}
                {canUpdate && p.planName.toLowerCase() !== "basic" && (
                  <Button
                    type="link"
                    size="small"
                    onClick={() => router.push(`/subscription-plans/details/${p.planId}`)}
                  >
                    Update Plan Price
                  </Button>
                )}
              </Space>
            ),
          },
        ]}
      />

      <Modal
        open={Boolean(featureModalPlan)}
        title={`Update Features — ${featureModalPlan?.planName ?? ""}`}
        onCancel={() => setFeatureModalPlan(null)}
        onOk={() => void handleSaveFeatures()}
        confirmLoading={saving}
      >
        <Select
          mode="tags"
          style={{ width: "100%" }}
          value={selectedFeatures}
          onChange={setSelectedFeatures}
          options={allFeatures}
          placeholder="Select or add plan features"
        />
      </Modal>
    </Card>
  );
}

/* ─── 10. Cancellation Policy ────────────────────────────────────────────── */

interface CancellationPolicyRow {
  policyId: number;
  userType: string;
  planName?: string;
  duration?: string;
  price?: number;
  timeBeforePickup: string;
  refundPercentage: number;
  updatedAt: string;
  isMinimumEligibleThreshold?: boolean;
}

function normalizeSubscriptionPolicies(raw: unknown): CancellationPolicyRow[] {
  const flatList = unwrapList<Record<string, unknown>>(raw, ["policies", "items", "data"]);
  if (flatList.length > 0) {
    return flatList.map((p, idx) => {
      const planPrice =
        p.planPrice && typeof p.planPrice === "object"
          ? (p.planPrice as Record<string, unknown>)
          : {};
      const planObj =
        planPrice.plan && typeof planPrice.plan === "object"
          ? (planPrice.plan as Record<string, unknown>)
          : {};
      const rawPlanName = String(
        p.planName ?? planObj.planName ?? planObj.planCode ?? "Silver"
      );
      const rawDuration = String(
        p.duration ?? planPrice.duration ?? "Monthly"
      );
      return {
        policyId: Number(p.policyId ?? p.id ?? idx + 1),
        userType: String(p.userType ?? "VEHICLE_OWNER"),
        planName: rawPlanName.charAt(0).toUpperCase() + rawPlanName.slice(1).toLowerCase(),
        duration: rawDuration.charAt(0).toUpperCase() + rawDuration.slice(1).toLowerCase(),
        price: Number(p.price ?? planPrice.price ?? 0),
        timeBeforePickup: String(p.timeBeforeExpiry ?? p.timeBeforePickup ?? "24:00"),
        refundPercentage: Number(p.refundPercentage ?? 80),
        updatedAt: String(p.updated_at ?? p.updatedAt ?? ""),
        isMinimumEligibleThreshold: Boolean(p.isMinimumEligibleThreshold ?? false),
      };
    });
  }

  // Handle plan-keyed object response: { SILVER: { monthly: [...], quarterly: [...], annually: [...] } }
  const container = unwrapInnerObj(raw);
  const rows: CancellationPolicyRow[] = [];
  for (const [planKey, durationsVal] of Object.entries(container)) {
    if (!durationsVal || typeof durationsVal !== "object" || Array.isArray(durationsVal)) {
      continue;
    }
    for (const [durKey, arrVal] of Object.entries(durationsVal as Record<string, unknown>)) {
      if (!Array.isArray(arrVal)) continue;
      for (const item of arrVal) {
        if (!item || typeof item !== "object") continue;
        const p = item as Record<string, unknown>;
        const planPrice =
          p.planPrice && typeof p.planPrice === "object"
            ? (p.planPrice as Record<string, unknown>)
            : {};
        const planObj =
          planPrice.plan && typeof planPrice.plan === "object"
            ? (planPrice.plan as Record<string, unknown>)
            : {};
        const rawPlanName = String(planObj.planName ?? planKey);
        const rawDuration = String(planPrice.duration ?? durKey);
        rows.push({
          policyId: Number(p.policyId ?? p.id ?? rows.length + 1),
          userType: String(p.userType ?? "VEHICLE_OWNER"),
          planName: rawPlanName.charAt(0).toUpperCase() + rawPlanName.slice(1).toLowerCase(),
          duration: rawDuration.charAt(0).toUpperCase() + rawDuration.slice(1).toLowerCase(),
          price: Number(planPrice.price ?? p.price ?? 0),
          timeBeforePickup: String(p.timeBeforeExpiry ?? p.timeBeforePickup ?? "0"),
          refundPercentage: Number(p.refundPercentage ?? 0),
          updatedAt: String(p.updated_at ?? p.updatedAt ?? ""),
          isMinimumEligibleThreshold: Boolean(p.isMinimumEligibleThreshold ?? false),
        });
      }
    }
  }
  return rows;
}

export function CancellationPolicyTab({ canUpdate }: { canUpdate: boolean }) {
  const [policyTypeTab, setPolicyTypeTab] = useState("transaction");
  const [userTypeTab, setUserTypeTab] = useState("VEHICLE_OWNER");
  const [txPolicies, setTxPolicies] = useState<CancellationPolicyRow[]>([]);
  const [subPolicies, setSubPolicies] = useState<CancellationPolicyRow[]>([]);
  const [coolingPeriods, setCoolingPeriods] = useState<
    Array<{ id: number; userType: string; coolingHours: number }>
  >([]);
  const [coolingHoursDraft, setCoolingHoursDraft] = useState<Record<string, number>>({});
  const [edits, setEdits] = useState<
    Record<number, { timeBeforePickup?: string; refundPercentage?: number }>
  >({});
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [txRes, subRes, coolRes] = await Promise.all([
        bffProxy<unknown>("order/transaction-policy"),
        bffProxy<unknown>("subscription/subscription-policy"),
        bffProxy<unknown>("users/cooling-period"),
      ]);
      if (txRes.success && txRes.data) {
        const list = unwrapList<Record<string, unknown>>(txRes.data, ["policies", "items", "data"]);
        setTxPolicies(
          list.map((p, idx) => ({
            policyId: Number(p.policyId ?? p.id ?? idx + 1),
            userType: String(p.userType ?? "VEHICLE_OWNER"),
            timeBeforePickup: String(p.timeBeforePickup ?? "12:00").slice(0, 5),
            refundPercentage: Number(p.refundPercentage ?? 85),
            updatedAt: String(p.updated_at ?? p.updatedAt ?? ""),
          }))
        );
      }
      if (subRes.success && subRes.data) {
        setSubPolicies(normalizeSubscriptionPolicies(subRes.data));
      }
      if (coolRes.success && coolRes.data) {
        const list = unwrapList<Record<string, unknown>>(coolRes.data, ["items", "data"]);
        const mapped = list.map((c, idx) => ({
          id: Number(c.coolingPeriodId ?? c.id ?? idx + 1),
          userType: String(c.userRole ?? c.userType ?? "VEHICLE_OWNER"),
          coolingHours: Number(c.coolingHours ?? c.value ?? 24),
        }));
        setCoolingPeriods(mapped);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const matchedCooling = coolingPeriods.find((c) => c.userType === userTypeTab);
  const coolingHours =
    coolingHoursDraft[userTypeTab] ?? matchedCooling?.coolingHours ?? 24;

  const saveTxPolicy = async (row: CancellationPolicyRow) => {
    const patch = edits[row.policyId] ?? {};
    const res = await bffProxy(`order/transaction-policy/${row.policyId}`, {
      method: "PUT",
      body: {
        timeBeforePickup: patch.timeBeforePickup ?? row.timeBeforePickup,
        refundPercentage: patch.refundPercentage ?? row.refundPercentage,
      },
    });
    if (res.success) {
      message.success("Transaction policy updated.");
      await load();
    } else {
      message.error(res.error?.message ?? "Failed to update transaction policy.");
    }
  };

  const saveSubPolicy = async (row: CancellationPolicyRow) => {
    const patch = edits[row.policyId] ?? {};
    const res = await bffProxy(`subscription/subscription-policy/${row.policyId}`, {
      method: "PUT",
      body: {
        timeBeforeExpiry: patch.timeBeforePickup ?? row.timeBeforePickup,
        refundPercentage: patch.refundPercentage ?? row.refundPercentage,
      },
    });
    if (res.success) {
      message.success("Subscription cancellation policy updated.");
      await load();
    } else {
      message.error(res.error?.message ?? "Failed to update subscription policy.");
    }
  };

  const saveCooling = async () => {
    const matched = coolingPeriods.find((c) => c.userType === userTypeTab);
    const id = matched?.id ?? 1;
    const res = await bffProxy(`users/cooling-period/${id}`, {
      method: "PUT",
      body: { coolingHours, value: coolingHours },
    });
    if (res.success) {
      message.success("Cooling period updated successfully.");
      await load();
    } else {
      message.error(res.error?.message ?? "Failed to update cooling period.");
    }
  };

  const filteredTx = txPolicies.filter((p) => p.userType === userTypeTab);

  const txPolicyColumns: ColumnsType<CancellationPolicyRow> = [
    { title: "S.N.", key: "sn", width: 65, render: (_, __, idx) => idx + 1 },
    { title: "User Type", dataIndex: "userType", key: "userType" },
    {
      title: "Time Before Pickup (HH:mm)",
      key: "timeBeforePickup",
      render: (_, r) => (
        <Input
          style={{ width: 110 }}
          disabled={!canUpdate}
          value={edits[r.policyId]?.timeBeforePickup ?? r.timeBeforePickup}
          onChange={(e) =>
            setEdits((prev) => ({
              ...prev,
              [r.policyId]: { ...prev[r.policyId], timeBeforePickup: e.target.value },
            }))
          }
        />
      ),
    },
    {
      title: "Refund Percentage",
      key: "refundPercentage",
      render: (_, r) => (
        <InputNumber
          min={0}
          max={100}
          disabled={!canUpdate}
          addonAfter="%"
          value={edits[r.policyId]?.refundPercentage ?? r.refundPercentage}
          onChange={(v) =>
            setEdits((prev) => ({
              ...prev,
              [r.policyId]: { ...prev[r.policyId], refundPercentage: Number(v ?? 0) },
            }))
          }
        />
      ),
    },
    {
      title: "Last Updated",
      dataIndex: "updatedAt",
      key: "updatedAt",
      render: (d: string) => formatDateOnly(d),
    },
    {
      title: "Actions",
      key: "actions",
      width: 100,
      render: (_, r) =>
        canUpdate ? (
          <Button type="primary" size="small" onClick={() => void saveTxPolicy(r)}>
            Save
          </Button>
        ) : (
          "—"
        ),
    },
  ];

  const subPolicyColumns: ColumnsType<CancellationPolicyRow> = [
    { title: "S.N.", key: "sn", width: 65, render: (_, __, idx) => idx + 1 },
    {
      title: "Plan Name",
      dataIndex: "planName",
      key: "planName",
      render: (v?: string) => v || "—",
    },
    {
      title: "Duration",
      dataIndex: "duration",
      key: "duration",
      render: (v?: string) => v || "—",
    },
    {
      title: "Price",
      dataIndex: "price",
      key: "price",
      render: (v?: number) => (v !== undefined && v > 0 ? `NPR ${v.toLocaleString()}` : "—"),
    },
    {
      title: "Time Before Expiry",
      key: "timeBeforeExpiry",
      render: (_, r) => (
        <Input
          style={{ width: 110 }}
          disabled={!canUpdate}
          value={edits[r.policyId]?.timeBeforePickup ?? r.timeBeforePickup}
          onChange={(e) =>
            setEdits((prev) => ({
              ...prev,
              [r.policyId]: { ...prev[r.policyId], timeBeforePickup: e.target.value },
            }))
          }
        />
      ),
    },
    {
      title: "Refund Percentage",
      key: "refundPercentage",
      render: (_, r) =>
        r.isMinimumEligibleThreshold ? (
          <span>Minimum Eligible Threshold</span>
        ) : (
          <InputNumber
            min={0}
            max={100}
            disabled={!canUpdate}
            addonAfter="%"
            value={edits[r.policyId]?.refundPercentage ?? r.refundPercentage}
            onChange={(v) =>
              setEdits((prev) => ({
                ...prev,
                [r.policyId]: { ...prev[r.policyId], refundPercentage: Number(v ?? 0) },
              }))
            }
          />
        ),
    },
    {
      title: "Last Updated",
      dataIndex: "updatedAt",
      key: "updatedAt",
      render: (d: string) => formatDateOnly(d),
    },
    {
      title: "Actions",
      key: "actions",
      width: 100,
      render: (_, r) =>
        canUpdate ? (
          <Button type="primary" size="small" onClick={() => void saveSubPolicy(r)}>
            Save
          </Button>
        ) : (
          "—"
        ),
    },
  ];

  return (
    <Card title="Cancellation Policy" style={{ borderRadius: 10 }}>
      <Tabs
        activeKey={policyTypeTab}
        onChange={setPolicyTypeTab}
        items={[
          {
            key: "transaction",
            label: "Transaction Cancellation Policy",
            children: (
              <Space direction="vertical" size={16} style={{ width: "100%" }}>
                <Tabs
                  size="small"
                  activeKey={userTypeTab}
                  onChange={setUserTypeTab}
                  items={[
                    { key: "VEHICLE_OWNER", label: "Vehicle Owner" },
                    { key: "SHIPPER", label: "Shipper" },
                  ]}
                />
                <Card size="small" style={{ backgroundColor: "#F8FAFC" }}>
                  <Space wrap>
                    <span>Cooling Period (Hours):</span>
                    <InputNumber
                      min={1}
                      max={720}
                      disabled={!canUpdate}
                      value={coolingHours}
                      onChange={(v) =>
                        setCoolingHoursDraft((prev) => ({
                          ...prev,
                          [userTypeTab]: Number(v ?? 24),
                        }))
                      }
                    />
                    {canUpdate && (
                      <Button type="primary" size="small" onClick={() => void saveCooling()}>
                        Save Cooling Period
                      </Button>
                    )}
                  </Space>
                </Card>
                <Table<CancellationPolicyRow>
                  rowKey="policyId"
                  loading={loading}
                  pagination={false}
                  scroll={{ x: 800 }}
                  dataSource={filteredTx.length > 0 ? filteredTx : txPolicies}
                  columns={txPolicyColumns}
                />
              </Space>
            ),
          },
          {
            key: "subscription",
            label: "Subscription Cancellation Policy",
            children: (
              <Table<CancellationPolicyRow>
                rowKey="policyId"
                loading={loading}
                pagination={false}
                scroll={{ x: 960 }}
                dataSource={subPolicies}
                columns={subPolicyColumns}
              />
            ),
          },
        ]}
      />
    </Card>
  );
}

/* ─── 11. Payment Commission ─────────────────────────────────────────────── */

export function PaymentCommissionTab({
  canView,
  canUpdate,
}: {
  canView: boolean;
  canUpdate: boolean;
}) {
  const router = useRouter();
  const [partners, setPartners] = useState<PaymentPartnerConfig[]>(DEFAULT_PAYMENT_PARTNERS);
  const [loading, setLoading] = useState(true);
  const [statusTarget, setStatusTarget] = useState<{
    id: number;
    checked: boolean;
  } | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await bffProxy<unknown>("payment/payment-partners");
      if (res.success && res.data) {
        const list = unwrapList<unknown>(res.data, ["items", "partners", "data"]).map(
          normalizePaymentPartner
        );
        if (list.length > 0) setPartners(list);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const confirmStatusChange = async () => {
    if (!statusTarget) return;
    setSaving(true);
    try {
      const res = await bffProxy(`payment/payment-partner/status/${statusTarget.id}`, {
        method: "PUT",
        body: { status: statusTarget.checked },
      });
      if (res.success) {
        setPartners((prev) =>
          prev.map((x) =>
            x.paymentPartnerId === statusTarget.id
              ? { ...x, status: statusTarget.checked }
              : x
          )
        );
        message.success("Payment partner status updated.");
      } else {
        message.error(res.error?.message ?? "Failed to update partner status.");
      }
    } finally {
      setSaving(false);
      setStatusTarget(null);
    }
  };

  return (
    <Card title="Payment Commission" style={{ borderRadius: 10 }}>
      <Table<PaymentPartnerConfig>
        rowKey="paymentPartnerId"
        loading={loading}
        dataSource={partners}
        pagination={false}
        scroll={{ x: 1000 }}
        columns={[
          { title: "S.N", key: "sn", width: 65, render: (_, __, i) => i + 1 },
          { title: "Partner Name", dataIndex: "partnerName", key: "partnerName" },
          { title: "Partner Type", dataIndex: "partnerType", key: "partnerType" },
          { title: "Merchant ID", dataIndex: "merchantId", key: "merchantId" },
          { title: "Remarks", dataIndex: "remark", key: "remark" },
          {
            title: "Application Date",
            dataIndex: "applicationOn",
            key: "applicationOn",
            render: (d: string) => (d ? formatDateOnly(d) : "N/A"),
          },
          { title: "Commission Type", dataIndex: "commissionType", key: "commissionType" },
          {
            title: "Status",
            key: "status",
            render: (_, p) => (
              <Space>
                <StatusTag status={p.status ? "ACTIVE" : "INACTIVE"} />
                <Switch
                  size="small"
                  checked={p.status}
                  disabled={!canUpdate}
                  onChange={(checked) =>
                    setStatusTarget({ id: p.paymentPartnerId, checked })
                  }
                />
              </Space>
            ),
          },
          {
            title: "Action",
            key: "action",
            width: 150,
            render: (_, p) => (
              <Space>
                {canView && (
                  <Button
                    type="text"
                    size="small"
                    icon={<EyeOutlined />}
                    onClick={() =>
                      router.push(`/payment-commission/detail/${p.paymentPartnerId}`)
                    }
                  >
                    View
                  </Button>
                )}
                {canUpdate && (
                  <Button
                    type="text"
                    size="small"
                    icon={<EditOutlined />}
                    onClick={() =>
                      router.push(`/payment-commission/edit/${p.paymentPartnerId}`)
                    }
                  >
                    Edit
                  </Button>
                )}
              </Space>
            ),
          },
        ]}
      />

      <ConfirmModal
        open={Boolean(statusTarget)}
        title="Change Partner Status"
        description="Are you sure you want to change the status?"
        confirmText="Update"
        loading={saving}
        onConfirm={() => void confirmStatusChange()}
        onCancel={() => setStatusTarget(null)}
      />
    </Card>
  );
}

/* ─── 12. Social Media (Read-Only Official Channels matching Legacy) ─────── */

const OFFICIAL_SOCIAL_LINKS = [
  {
    platform: "Facebook",
    url: "https://www.facebook.com/lodbodnepal",
    icon: <FacebookOutlined />,
    color: "#1877F2",
  },
  {
    platform: "Instagram",
    url: "https://www.instagram.com/lodbod_official",
    icon: <InstagramOutlined />,
    color: "#E4405F",
  },
  {
    platform: "YouTube",
    url: "https://www.youtube.com/channel/UC38fLGMxGtIquhu0JTQK8MA",
    icon: <YoutubeOutlined />,
    color: "#FF0000",
  },
  {
    platform: "LinkedIn",
    url: "https://www.linkedin.com/company/lodbod",
    icon: <LinkedinOutlined />,
    color: "#0077B5",
  },
  {
    platform: "TikTok",
    url: "https://www.tiktok.com/@lodbod_official",
    icon: <span style={{ fontWeight: 700, fontSize: 16 }}>♪</span>,
    color: "#111827",
  },
];

export function SocialMediaTab() {
  return (
    <Card title="Social Media" style={{ borderRadius: 10, maxWidth: 640 }}>
      <Typography.Paragraph style={{ color: "#475467", marginBottom: 16 }}>
        Official LODBOD Nepal social media channels.
      </Typography.Paragraph>
      <Space direction="vertical" size={12} style={{ width: "100%" }}>
        {OFFICIAL_SOCIAL_LINKS.map((link) => (
          <a
            key={link.platform}
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "10px 14px",
              borderRadius: 8,
              border: "1px solid #EAECF0",
              backgroundColor: "#F9FAFB",
              color: "#101828",
              textDecoration: "none",
              fontWeight: 600,
            }}
          >
            <span style={{ color: link.color, fontSize: 20, display: "inline-flex" }}>
              {link.icon}
            </span>
            <span>{link.platform}</span>
          </a>
        ))}
      </Space>
    </Card>
  );
}
