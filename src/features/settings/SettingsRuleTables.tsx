"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CopyOutlined, KeyOutlined, PlusOutlined, SearchOutlined } from "@ant-design/icons";
import {
  Button,
  Card,
  Col,
  Divider,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Space,
  Switch,
  Table,
  Tabs,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { appMessage as message } from "@/core/theme/feedback";
import ConfirmModal from "@/features/shared/components/ConfirmModal";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { formatDateOnly, unwrapList } from "@/features/shared/utils/dataUtils";

function unwrapObject(payload: unknown): Record<string, unknown> {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return {};
  const obj = payload as Record<string, unknown>;
  if (obj.data && typeof obj.data === "object" && !Array.isArray(obj.data)) {
    return obj.data as Record<string, unknown>;
  }
  return obj;
}

/* ─── 1. Vehicle Type Config ─────────────────────────────────────────────── */

interface VehicleTypeConfigRow {
  vehicleTypeId: number;
  typeName: string;
  allowBid: boolean;
}

export function VehicleTypeConfigTab({ canUpdate }: { canUpdate: boolean }) {
  const [rows, setRows] = useState<VehicleTypeConfigRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await bffProxy<unknown>("order/vehicle-types", {
        query: { page: 1, limit: 100 },
      });
      if (res.success && res.data) {
        const list = unwrapList<Record<string, unknown>>(res.data, [
          "vehicleTypes",
          "items",
          "data",
        ]);
        setRows(
          list.map((v, idx) => ({
            vehicleTypeId: Number(v.vehicleTypeId ?? v.id ?? idx + 1),
            typeName: String(v.typeName ?? v.name ?? `Vehicle Type ${idx + 1}`),
            allowBid: v.allowBid !== undefined ? Boolean(v.allowBid) : true,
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

  const handleToggle = async (vehicleTypeId: number, checked: boolean) => {
    setTogglingId(vehicleTypeId);
    try {
      const res = await bffProxy("order/allow-bid", {
        method: "PUT",
        body: { vehicleTypeId, allowBid: checked },
      });
      if (res.success) {
        setRows((prev) =>
          prev.map((r) =>
            r.vehicleTypeId === vehicleTypeId ? { ...r, allowBid: checked } : r
          )
        );
        message.success("Vehicle type request eligibility updated.");
      } else {
        message.error(res.error?.message ?? "Failed to update vehicle type config.");
      }
    } finally {
      setTogglingId(null);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? rows.filter((r) => r.typeName.toLowerCase().includes(q)) : rows;
  }, [rows, search]);

  const columns: ColumnsType<VehicleTypeConfigRow> = [
    {
      title: "Type Name",
      dataIndex: "typeName",
      key: "typeName",
      render: (t: string) => <span style={{ fontWeight: 500 }}>{t}</span>,
    },
    ...(canUpdate
      ? [
          {
            title: "Allow for New Requests",
            key: "allowBid",
            width: 220,
            render: (_: unknown, r: VehicleTypeConfigRow) => (
              <Switch
                checkedChildren="Yes"
                unCheckedChildren="No"
                checked={r.allowBid}
                loading={togglingId === r.vehicleTypeId}
                onChange={(checked) => void handleToggle(r.vehicleTypeId, checked)}
              />
            ),
          },
        ]
      : []),
  ];

  return (
    <Card
      title="Vehicle Type"
      extra={
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder="Search vehicle type..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ width: 240 }}
        />
      }
      style={{ borderRadius: 10 }}
    >
      <Typography.Paragraph style={{ color: "#475467", marginBottom: 16 }}>
        Allow vehicle types to create new order.
      </Typography.Paragraph>
      <Table<VehicleTypeConfigRow>
        rowKey="vehicleTypeId"
        loading={loading}
        columns={columns}
        dataSource={filtered}
        pagination={{ pageSize: 10 }}
      />
    </Card>
  );
}

/* ─── 2. Vehicle Status Config ───────────────────────────────────────────── */

interface VehicleStatusConfigRow {
  vehicleStatusId: number;
  statusName: string;
  eligibleForBid: boolean;
}

export function VehicleStatusConfigTab({ canUpdate }: { canUpdate: boolean }) {
  const [rows, setRows] = useState<VehicleStatusConfigRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await bffProxy<unknown>("vehicle/eligible-vehicle-status");
      if (res.success && res.data) {
        const list = unwrapList<Record<string, unknown>>(res.data, ["items", "data"]);
        setRows(
          list.map((s, idx) => ({
            vehicleStatusId: Number(s.vehicleStatusId ?? s.id ?? idx + 1),
            statusName: String(s.statusName ?? s.status ?? `STATUS_${idx + 1}`),
            eligibleForBid: Boolean(s.eligibleForBid ?? s.allowForNewRequests ?? false),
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

  const handleToggle = async (vehicleStatusId: number, checked: boolean) => {
    setTogglingId(vehicleStatusId);
    try {
      const res = await bffProxy(`vehicle/eligible-vehicle-status/${vehicleStatusId}`, {
        method: "PUT",
        body: { allowForNewRequests: checked, eligibleForBid: checked },
      });
      if (res.success) {
        setRows((prev) =>
          prev.map((r) =>
            r.vehicleStatusId === vehicleStatusId ? { ...r, eligibleForBid: checked } : r
          )
        );
        message.success("Vehicle status configuration updated.");
      } else {
        message.error(res.error?.message ?? "Failed to update vehicle status.");
      }
    } finally {
      setTogglingId(null);
    }
  };

  const columns: ColumnsType<VehicleStatusConfigRow> = [
    {
      title: "Vehicle Status",
      dataIndex: "statusName",
      key: "statusName",
      render: (t: string) => <span style={{ fontWeight: 500 }}>{t}</span>,
    },
    ...(canUpdate
      ? [
          {
            title: "Allow for New Requests",
            key: "eligibleForBid",
            width: 220,
            render: (_: unknown, r: VehicleStatusConfigRow) => (
              <Switch
                checkedChildren="Yes"
                unCheckedChildren="No"
                checked={r.eligibleForBid}
                loading={togglingId === r.vehicleStatusId}
                onChange={(checked) => void handleToggle(r.vehicleStatusId, checked)}
              />
            ),
          },
        ]
      : []),
  ];

  return (
    <Card title="Vehicle Status" style={{ borderRadius: 10 }}>
      <Typography.Paragraph style={{ color: "#475467", marginBottom: 16 }}>
        Allow vehicle status to get new order.
      </Typography.Paragraph>
      <Table<VehicleStatusConfigRow>
        rowKey="vehicleStatusId"
        loading={loading}
        columns={columns}
        dataSource={rows}
        pagination={false}
      />
    </Card>
  );
}

/* ─── 3. Generate Hash ───────────────────────────────────────────────────── */

export function GenerateHashTab() {
  const [tqmsKey, setTqmsKey] = useState("TQMS-LIVE-HASH-KEY-2026");
  const [websiteKey, setWebsiteKey] = useState("LODBOD-WEB-HASH-KEY-2026");
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);

  const loadKeys = useCallback(async () => {
    try {
      const res = await bffProxy<unknown>("auth/hash");
      if (res.success && res.data) {
        const list = unwrapList<Record<string, unknown>>(res.data, [
          "hashes",
          "keys",
          "items",
          "data",
        ]);
        if (list.length > 0) {
          const tqms = list.find((k) => String(k.hashType ?? "") === "TQMS");
          const web = list.find((k) => String(k.hashType ?? "") === "LODBOD_WEBSITE");
          if (tqms?.hashValue) setTqmsKey(String(tqms.hashValue));
          if (web?.hashValue) setWebsiteKey(String(web.hashValue));
        } else {
          const obj = unwrapObject(res.data);
          if (obj.tqmsKey) setTqmsKey(String(obj.tqmsKey));
          if (obj.websiteKey) setWebsiteKey(String(obj.websiteKey));
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadKeys();
  }, [loadKeys]);

  const handleCopy = (val: string) => {
    void navigator.clipboard?.writeText(val);
    message.success("Key copied to clipboard");
  };

  const handleRegenerate = async () => {
    setRegenerating(true);
    try {
      const res = await bffProxy<{ hash?: string }>("users/tqms-hash", {
        method: "POST",
        body: { regenerate: true },
      });
      if (res.success) {
        const nextHash =
          res.data?.hash ??
          `TQMS-${Math.random().toString(36).slice(2, 10).toUpperCase()}-${Date.now()
            .toString(36)
            .toUpperCase()}`;
        setTqmsKey(nextHash);
        message.success("New Hash Key Generated");
      } else {
        message.error(res.error?.message ?? "Unable to generate new hash key.");
      }
    } finally {
      setRegenerating(false);
    }
  };

  return (
    <Space direction="vertical" size={16} style={{ width: "100%", maxWidth: 800 }}>
      <Card title="Key For TQMS" loading={loading} style={{ borderRadius: 10 }}>
        <Space direction="vertical" size={12} style={{ width: "100%" }}>
          <Input value={tqmsKey} readOnly prefix={<KeyOutlined />} />
          <Space>
            <Button icon={<CopyOutlined />} onClick={() => handleCopy(tqmsKey)}>
              Copy TQMS Key
            </Button>
            <Button type="primary" loading={regenerating} onClick={() => void handleRegenerate()}>
              Generate New Hash
            </Button>
          </Space>
        </Space>
      </Card>

      <Card title="Key For LODBOD Website" loading={loading} style={{ borderRadius: 10 }}>
        <Space direction="vertical" size={12} style={{ width: "100%" }}>
          <Input value={websiteKey} readOnly prefix={<KeyOutlined />} />
          <div>
            <Button icon={<CopyOutlined />} onClick={() => handleCopy(websiteKey)}>
              Copy LODBOD Website Key
            </Button>
          </div>
        </Space>
      </Card>
    </Space>
  );
}

/* ─── 4. Speed ───────────────────────────────────────────────────────────── */

interface SpeedLimitRow {
  serial: number;
  maxSpeed: number;
  unit: string;
}

export function SpeedConfigTab({ canUpdate }: { canUpdate: boolean }) {
  const [rows, setRows] = useState<SpeedLimitRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();

  const load = useCallback(async () => {
    try {
      const res = await bffProxy<unknown>("vehicle/speed-limit");
      if (res.success && res.data) {
        const list = unwrapList<Record<string, unknown>>(res.data, [
          "speedLimits",
          "items",
          "data",
        ]);
        const inner = unwrapObject(res.data);
        const source =
          list.length > 0
            ? list
            : inner.maxSpeed !== undefined || inner.speedLimitKmph !== undefined
            ? [inner]
            : [];
        const parsed = source.map((o, idx) => ({
          serial: idx + 1,
          maxSpeed: Number(o.maxSpeed ?? o.speedLimitKmph ?? 60),
          unit: String(o.unit ?? "KM"),
        }));
        setRows(parsed.length > 0 ? parsed : [{ serial: 1, maxSpeed: 60, unit: "KM" }]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (vals: { maxSpeed: number }) => {
    setSaving(true);
    try {
      const res = await bffProxy("vehicle/speed-limit", {
        method: "POST",
        body: { maxSpeed: Number(vals.maxSpeed) },
      });
      if (res.success) {
        message.success("Max speed updated successfully.");
        setModalOpen(false);
        await load();
      } else {
        message.error(res.error?.message ?? "Failed to update speed limit.");
      }
    } finally {
      setSaving(false);
    }
  };

  const columns: ColumnsType<SpeedLimitRow> = [
    { title: "S.N.", dataIndex: "serial", key: "serial", width: 80 },
    { title: "Max Speed", dataIndex: "maxSpeed", key: "maxSpeed" },
    { title: "Unit", dataIndex: "unit", key: "unit" },
    ...(canUpdate
      ? [
          {
            title: "Action",
            key: "action",
            width: 120,
            render: (_: unknown, r: SpeedLimitRow) => (
              <Button
                type="primary"
                size="small"
                onClick={() => {
                  form.setFieldsValue({ maxSpeed: r.maxSpeed });
                  setModalOpen(true);
                }}
              >
                Edit
              </Button>
            ),
          },
        ]
      : []),
  ];

  return (
    <Card
      title="Speed Limit"
      extra={
        canUpdate &&
        rows.length === 0 && (
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => {
              form.resetFields();
              setModalOpen(true);
            }}
          >
            + Add Max Speed Data
          </Button>
        )
      }
      style={{ borderRadius: 10 }}
    >
      <Table<SpeedLimitRow>
        rowKey="serial"
        loading={loading}
        columns={columns}
        dataSource={rows}
        pagination={false}
      />

      <Modal
        open={modalOpen}
        title={rows.length > 0 ? "Edit Max Speed" : "Add Max Speed"}
        onCancel={() => setModalOpen(false)}
        footer={null}
      >
        <Form form={form} layout="vertical" onFinish={(v) => void handleSave(v)}>
          <Form.Item
            name="maxSpeed"
            label="Max Speed"
            rules={[{ required: true, message: "Please enter the maximum speed" }]}
          >
            <InputNumber min={1} max={180} addonAfter="km/hr" style={{ width: "100%" }} />
          </Form.Item>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <Button onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="primary" htmlType="submit" loading={saving}>
              {rows.length > 0 ? "Update" : "Add"}
            </Button>
          </div>
        </Form>
      </Modal>
    </Card>
  );
}

/* ─── 5. Estimated Price ─────────────────────────────────────────────────── */

export function EstimatedPriceTab() {
  const [teraiForm] = Form.useForm();
  const [hillForm] = Form.useForm();
  const [enabled, setEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [savingRegion, setSavingRegion] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await bffProxy<unknown>("order/estimate-price");
      if (res.success && res.data) {
        const list = unwrapList<Record<string, unknown>>(res.data, [
          "estimatedRule",
          "rules",
          "items",
          "data",
        ]);
        if (list.length > 0) {
          const terai = list.find((r) => String(r.region ?? "").toLowerCase() === "terai");
          const hill = list.find((r) => String(r.region ?? "").toLowerCase() === "hill");
          if (terai) {
            teraiForm.setFieldsValue({
              perTonPerKm: Number(terai.perTonPerKm ?? terai.ratePerKmPerTon ?? 6.5),
              adjustment: Number(terai.adjustment ?? 0),
            });
            setEnabled(Boolean(terai.active ?? true));
          }
          if (hill) {
            hillForm.setFieldsValue({
              perTonPerKm: Number(hill.perTonPerKm ?? hill.ratePerKmPerTon ?? 9.2),
              adjustment: Number(hill.adjustment ?? 5),
            });
          }
        } else {
          const obj = unwrapObject(res.data);
          const terai = (obj.terai && typeof obj.terai === "object" ? obj.terai : {}) as Record<
            string,
            unknown
          >;
          const hill = (obj.hill && typeof obj.hill === "object" ? obj.hill : {}) as Record<
            string,
            unknown
          >;
          if (Object.keys(terai).length > 0) {
            teraiForm.setFieldsValue({
              perTonPerKm: Number(terai.ratePerKmPerTon ?? terai.perTonPerKm ?? 6.5),
              adjustment: Number(terai.adjustment ?? 0),
            });
          }
          if (Object.keys(hill).length > 0) {
            hillForm.setFieldsValue({
              perTonPerKm: Number(hill.ratePerKmPerTon ?? hill.perTonPerKm ?? 9.2),
              adjustment: Number(hill.adjustment ?? 5),
            });
          }
        }
      }
    } finally {
      setLoading(false);
    }
  }, [teraiForm, hillForm]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleToggleEnabled = async (checked: boolean) => {
    const res = await bffProxy("order/apply-estimated-fare", {
      method: "POST",
      body: { active: checked },
    });
    if (res.success) {
      setEnabled(checked);
      message.success(`Estimated Fare Rule ${checked ? "Enabled" : "Disabled"}`);
    } else {
      message.error(res.error?.message ?? "Failed to toggle estimated fare rule.");
    }
  };

  const handleSaveRegion = async (
    region: "Terai" | "Hill",
    vals: { perTonPerKm: number; adjustment: number }
  ) => {
    setSavingRegion(region);
    try {
      const res = await bffProxy("order/estimate-price", {
        method: "POST",
        body: {
          region,
          perTonPerKm: Number(vals.perTonPerKm),
          adjustment: Number(vals.adjustment),
        },
      });
      if (res.success) {
        message.success(`Rules for ${region} region updated successfully.`);
      } else {
        message.error(res.error?.message ?? `Unable to update rules for ${region} region.`);
      }
    } finally {
      setSavingRegion(null);
    }
  };

  return (
    <Card
      title="Estimated Price"
      loading={loading}
      extra={<Switch checked={enabled} onChange={(c) => void handleToggleEnabled(c)} />}
      style={{ borderRadius: 10 }}
    >
      <Row gutter={[24, 24]}>
        <Col xs={24} md={12}>
          <Typography.Title level={5}>Rules for Terai region</Typography.Title>
          <Form
            form={teraiForm}
            layout="vertical"
            initialValues={{ perTonPerKm: 6.5, adjustment: 0 }}
            onFinish={(v) => void handleSaveRegion("Terai", v)}
          >
            <Form.Item
              name="perTonPerKm"
              label="Rate Per KM Per TON"
              rules={[{ required: true, message: "Please enter the Rate Per KM Per TON!" }]}
            >
              <InputNumber min={0.1} step={0.1} style={{ width: "100%" }} />
            </Form.Item>
            <Form.Item
              name="adjustment"
              label="Adjustment"
              rules={[{ required: true, message: "Please enter the Adjustment!" }]}
            >
              <InputNumber min={0} step={0.5} style={{ width: "100%" }} />
            </Form.Item>
            <Button
              type="primary"
              htmlType="submit"
              loading={savingRegion === "Terai"}
            >
              Save
            </Button>
          </Form>
        </Col>

        <Col xs={24} md={12}>
          <Typography.Title level={5}>Rules for Hill region</Typography.Title>
          <Form
            form={hillForm}
            layout="vertical"
            initialValues={{ perTonPerKm: 9.2, adjustment: 5 }}
            onFinish={(v) => void handleSaveRegion("Hill", v)}
          >
            <Form.Item
              name="perTonPerKm"
              label="Rate Per KM Per TON"
              rules={[{ required: true, message: "Please enter the Rate Per KM Per TON!" }]}
            >
              <InputNumber min={0.1} step={0.1} style={{ width: "100%" }} />
            </Form.Item>
            <Form.Item
              name="adjustment"
              label="Adjustment"
              rules={[{ required: true, message: "Please enter the Adjustment!" }]}
            >
              <InputNumber min={0} step={0.5} style={{ width: "100%" }} />
            </Form.Item>
            <Button
              type="primary"
              htmlType="submit"
              loading={savingRegion === "Hill"}
            >
              Save
            </Button>
          </Form>
        </Col>
      </Row>
    </Card>
  );
}

/* ─── 6. Notification Schedule ───────────────────────────────────────────── */

interface ExpiryReminderRow {
  reminderId: number;
  duration: string;
  remindBeforeDays: number;
}

export function NotificationScheduleTab({ canUpdate }: { canUpdate: boolean }) {
  const [subTab, setSubTab] = useState("document");
  const [docDays, setDocDays] = useState<number>(15);
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [reminders, setReminders] = useState<ExpiryReminderRow[]>([]);
  const [editingValues, setEditingValues] = useState<Record<number, number>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [docForm] = Form.useForm();

  const load = useCallback(async () => {
    try {
      const [docRes, subRes] = await Promise.all([
        bffProxy<unknown>("vehicle/document-expiry-day"),
        bffProxy<unknown>("subscription/expiry-reminder"),
      ]);
      if (docRes.success && docRes.data) {
        const docList = unwrapList<Record<string, unknown>>(docRes.data, [
          "documentExpiryDays",
          "items",
          "data",
        ]);
        const docObj = docList[0] ?? unwrapObject(docRes.data);
        if (
          docObj.daysBeforeExpiry !== undefined ||
          docObj.day !== undefined ||
          docObj.expiryDays !== undefined
        ) {
          setDocDays(
            Number(docObj.daysBeforeExpiry ?? docObj.day ?? docObj.expiryDays ?? 15)
          );
        }
      }
      if (subRes.success && subRes.data) {
        const list = unwrapList<Record<string, unknown>>(subRes.data, ["items", "data"]);
        const mapped = list.map((r, idx) => ({
          reminderId: Number(r.reminderId ?? r.id ?? idx + 1),
          duration: String(r.duration ?? "Annually"),
          remindBeforeDays: Number(r.remindBeforeDays ?? r.daysBeforeExpiry ?? 7),
        }));
        const finalRows =
          mapped.length > 0
            ? mapped
            : [
                { reminderId: 1, duration: "Monthly", remindBeforeDays: 7 },
                { reminderId: 2, duration: "Quarterly", remindBeforeDays: 15 },
                { reminderId: 3, duration: "Annually", remindBeforeDays: 30 },
              ];
        setReminders(finalRows);
        setEditingValues(
          Object.fromEntries(finalRows.map((x) => [x.reminderId, x.remindBeforeDays]))
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSaveDocDays = async (vals: { day: number }) => {
    setSaving(true);
    try {
      const res = await bffProxy("vehicle/document-expiry-day", {
        method: "POST",
        body: { day: Number(vals.day), daysBeforeExpiry: Number(vals.day) },
      });
      if (res.success) {
        setDocDays(Number(vals.day));
        setDocModalOpen(false);
        message.success("Notification schedule updated successfully.");
      } else {
        message.error(res.error?.message ?? "Failed to update notification schedule.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveReminder = async (row: ExpiryReminderRow) => {
    const val = Number(editingValues[row.reminderId] ?? row.remindBeforeDays);
    const res = await bffProxy(`subscription/expiry-reminder/${row.reminderId}`, {
      method: "PUT",
      body: { remindBeforeDays: val },
    });
    if (res.success) {
      setReminders((prev) =>
        prev.map((r) =>
          r.reminderId === row.reminderId ? { ...r, remindBeforeDays: val } : r
        )
      );
      message.success(`Reminder for ${row.duration} updated to ${val} day(s).`);
    } else {
      message.error(res.error?.message ?? "Failed to update reminder.");
    }
  };

  return (
    <Card title="Notification Schedule" style={{ borderRadius: 10 }}>
      <Tabs
        tabPosition="left"
        activeKey={subTab}
        onChange={setSubTab}
        items={[
          {
            key: "document",
            label: "Document Expiry",
            children: (
              <div style={{ maxWidth: 460 }}>
                <Table<{ day: number }>
                  rowKey="day"
                  loading={loading}
                  pagination={false}
                  dataSource={[{ day: docDays }]}
                  columns={[
                    {
                      title: "Send Notification before day(s)",
                      dataIndex: "day",
                      key: "day",
                      render: (v: number) => `${v} day(s)`,
                    },
                  ]}
                  footer={() =>
                    canUpdate ? (
                      <div style={{ textAlign: "right" }}>
                        <Button
                          type="primary"
                          onClick={() => {
                            docForm.setFieldsValue({ day: docDays });
                            setDocModalOpen(true);
                          }}
                        >
                          Update Schedule
                        </Button>
                      </div>
                    ) : null
                  }
                />
              </div>
            ),
          },
          {
            key: "subscription",
            label: "Subscription Plan Expiry",
            children: (
              <Table<ExpiryReminderRow>
                rowKey="reminderId"
                loading={loading}
                pagination={false}
                dataSource={reminders}
                columns={[
                  {
                    title: "Duration",
                    dataIndex: "duration",
                    key: "duration",
                    render: (d: string) => d.charAt(0).toUpperCase() + d.slice(1),
                  },
                  {
                    title: "Remind Before Days",
                    key: "remindBeforeDays",
                    render: (_, r) => (
                      <InputNumber
                        min={1}
                        max={365}
                        value={editingValues[r.reminderId] ?? r.remindBeforeDays}
                        onChange={(v) =>
                          setEditingValues((prev) => ({
                            ...prev,
                            [r.reminderId]: Number(v ?? 0),
                          }))
                        }
                        addonAfter="days"
                      />
                    ),
                  },
                  {
                    title: "Action",
                    key: "action",
                    width: 110,
                    render: (_, r) => (
                      <Button
                        type="primary"
                        size="small"
                        disabled={
                          (editingValues[r.reminderId] ?? r.remindBeforeDays) ===
                          r.remindBeforeDays
                        }
                        onClick={() => void handleSaveReminder(r)}
                      >
                        Save
                      </Button>
                    ),
                  },
                ]}
              />
            ),
          },
        ]}
      />

      <Modal
        open={docModalOpen}
        title="Update Schedule"
        onCancel={() => setDocModalOpen(false)}
        footer={null}
      >
        <Form form={docForm} layout="vertical" onFinish={(v) => void handleSaveDocDays(v)}>
          <Form.Item
            name="day"
            label="Send Notification before days"
            rules={[{ required: true, message: "Please enter the number of day(s)" }]}
          >
            <InputNumber min={0} max={365} style={{ width: "100%" }} />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={saving}>
            Submit
          </Button>
        </Form>
      </Modal>
    </Card>
  );
}

/* ─── 7. Order Matching Criteria ─────────────────────────────────────────── */

interface MatchingCriteriaRow {
  criteriaId: number;
  criteriaName: string;
  description: string;
  value: number;
  unit: string;
  updatedAt: string;
}

export function OrderMatchingCriteriaTab({ canUpdate }: { canUpdate: boolean }) {
  const [rows, setRows] = useState<MatchingCriteriaRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingValues, setEditingValues] = useState<Record<number, number>>({});
  const [confirmRow, setConfirmRow] = useState<MatchingCriteriaRow | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await bffProxy<unknown>("order/matching-criteria");
      if (res.success && res.data) {
        const list = unwrapList<Record<string, unknown>>(res.data, ["items", "data"]);
        const mapped = list.map((c, idx) => ({
          criteriaId: Number(c.criteriaId ?? c.id ?? idx + 1),
          criteriaName: String(c.criteriaName ?? `Criteria ${idx + 1}`),
          description: String(c.criteriaDescription ?? c.description ?? "—"),
          value: Number(c.value ?? 0),
          unit: String(c.unit ?? "KM"),
          updatedAt: String(c.updated_at ?? c.updatedAt ?? ""),
        }));
        setRows(mapped);
        setEditingValues(Object.fromEntries(mapped.map((m) => [m.criteriaId, m.value])));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleConfirmSave = async () => {
    if (!confirmRow) return;
    setSaving(true);
    try {
      const nextVal = Number(editingValues[confirmRow.criteriaId] ?? confirmRow.value);
      const res = await bffProxy(`order/matching-criteria/${confirmRow.criteriaId}`, {
        method: "PUT",
        body: { value: nextVal },
      });
      if (res.success) {
        setRows((prev) =>
          prev.map((r) =>
            r.criteriaId === confirmRow.criteriaId
              ? { ...r, value: nextVal, updatedAt: new Date().toISOString() }
              : r
          )
        );
        message.success("Order matching criteria updated successfully.");
      } else {
        message.error(res.error?.message ?? "Failed to update criteria.");
      }
    } finally {
      setSaving(false);
      setConfirmRow(null);
    }
  };

  const columns: ColumnsType<MatchingCriteriaRow> = [
    {
      title: "S.N.",
      key: "sn",
      width: 65,
      render: (_, __, idx) => idx + 1,
    },
    { title: "Criteria Name", dataIndex: "criteriaName", key: "criteriaName" },
    { title: "Description", dataIndex: "description", key: "description" },
    {
      title: "Value",
      key: "value",
      render: (_, r) => (
        <InputNumber
          min={0}
          disabled={!canUpdate}
          value={editingValues[r.criteriaId] ?? r.value}
          onChange={(v) =>
            setEditingValues((prev) => ({ ...prev, [r.criteriaId]: Number(v ?? 0) }))
          }
        />
      ),
    },
    { title: "Unit", dataIndex: "unit", key: "unit" },
    {
      title: "Last Updated",
      dataIndex: "updatedAt",
      key: "updatedAt",
      render: (d: string) => formatDateOnly(d),
    },
    {
      title: "Actions",
      key: "actions",
      width: 110,
      render: (_, r) =>
        canUpdate ? (
          <Button
            type="primary"
            size="small"
            disabled={(editingValues[r.criteriaId] ?? r.value) === r.value}
            onClick={() => setConfirmRow(r)}
          >
            Save
          </Button>
        ) : (
          "—"
        ),
    },
  ];

  return (
    <Card title="Order Matching Criteria" style={{ borderRadius: 10 }}>
      <Table<MatchingCriteriaRow>
        rowKey="criteriaId"
        loading={loading}
        columns={columns}
        dataSource={rows}
        pagination={false}
        scroll={{ x: 900 }}
      />
      <Divider style={{ margin: "12px 0" }} />
      <Typography.Text style={{ color: "#667085", fontSize: 12 }}>
        Changes take effect immediately for upcoming shipment matching runs.
      </Typography.Text>

      <ConfirmModal
        open={Boolean(confirmRow)}
        title="Confirm Criteria Update"
        description="Are you sure you want to save these changes?"
        confirmText="Save"
        loading={saving}
        onConfirm={() => void handleConfirmSave()}
        onCancel={() => setConfirmRow(null)}
      />
    </Card>
  );
}
