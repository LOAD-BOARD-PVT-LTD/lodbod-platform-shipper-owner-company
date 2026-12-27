"use client";

import React, { useState } from "react";
import { Button, Card, Form, Input, InputNumber, Space, Switch } from "antd";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { appMessage as message } from "@/core/theme/feedback";

export interface RuleFieldDef {
  name: string;
  label: string;
  type: "number" | "text" | "textarea" | "switch";
  min?: number;
  max?: number;
  addonAfter?: string;
  placeholder?: string;
}

export function RuleFormTab({
  title,
  description,
  endpoint,
  method = "PUT",
  initialValues,
  fields,
  readOnly = false,
  onSaved,
}: {
  title: string;
  description: string;
  endpoint: string;
  method?: "POST" | "PUT";
  initialValues: Record<string, unknown>;
  fields: RuleFieldDef[];
  readOnly?: boolean;
  onSaved?: (vals: Record<string, unknown>) => void;
}) {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);

  const handleSave = async (vals: Record<string, unknown>) => {
    setSaving(true);
    try {
      const res = await bffProxy(endpoint, { method, body: vals });
      if (res.success) {
        message.success(`${title} saved successfully.`);
        onSaved?.(vals);
      } else {
        message.error(res.error?.message ?? `Failed to save ${title}.`);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title={title} style={{ borderRadius: 10 }}>
      <p style={{ color: "#475467", marginBottom: 16 }}>{description}</p>
      <Form
        form={form}
        layout="vertical"
        initialValues={initialValues}
        onFinish={(v) => void handleSave(v)}
        style={{ maxWidth: 620 }}
      >
        {fields.map((f) => (
          <Form.Item
            key={f.name}
            name={f.name}
            label={f.label}
            valuePropName={f.type === "switch" ? "checked" : "value"}
          >
            {f.type === "number" ? (
              <InputNumber
                min={f.min}
                max={f.max}
                addonAfter={f.addonAfter}
                disabled={readOnly}
                style={{ width: "100%" }}
              />
            ) : f.type === "textarea" ? (
              <Input.TextArea
                rows={3}
                disabled={readOnly}
                placeholder={f.placeholder}
              />
            ) : f.type === "switch" ? (
              <Switch disabled={readOnly} />
            ) : (
              <Input disabled={readOnly} placeholder={f.placeholder} />
            )}
          </Form.Item>
        ))}

        {!readOnly && (
          <Space>
            <Button type="primary" htmlType="submit" loading={saving}>
              Save Configuration
            </Button>
          </Space>
        )}
      </Form>
    </Card>
  );
}

export default RuleFormTab;
