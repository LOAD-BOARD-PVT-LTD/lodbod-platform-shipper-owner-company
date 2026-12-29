"use client";

import React, { useEffect, useState } from "react";
import { SaveOutlined } from "@ant-design/icons";
import {
  Button,
  Card,
  Col,
  Form,
  Input,
  Row,
  Space,
  Spin,
  Switch,
} from "antd";
import { useRouter } from "next/navigation";
import type { DigitalContractDto } from "@/core/contracts/domain";
import { appMessage as message } from "@/core/theme/feedback";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import RichTextEditor from "./RichTextEditor";

const DIGITAL_CONTRACT_TAGS = [
  "shipper_name",
  "shipment_materials",
  "transaction_fee",
  "vehicle_owner_name",
  "vehicle_number",
  "driver_name",
  "date",
  "shipper_address",
  "vehicle_owner_address",
  "bid_price",
];

export function DigitalContractFormView() {
  const router = useRouter();
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [template, setTemplate] = useState("");
  const [existingId, setExistingId] = useState<number | undefined>(undefined);

  useEffect(() => {
    let active = true;
    bffProxy<DigitalContractDto[] | DigitalContractDto>("order/digital-contract")
      .then((res) => {
        if (!active) return;
        if (res.success && res.data) {
          const list = unwrapList<DigitalContractDto>(res.data, ["items", "data"]);
          const first =
            list[0] ??
            (!Array.isArray(res.data) &&
            typeof res.data === "object" &&
            "template" in res.data
              ? (res.data as DigitalContractDto)
              : null);
          if (first) {
            setExistingId(first.digitalContractId);
            setTemplate(first.template ?? "");
            form.setFieldsValue({
              title: first.title ?? "LODBOD Standard Freight Carriage & Liability Agreement",
              version: first.version ?? "2.5",
              isActive: first.isActive ?? true,
            });
          }
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [form]);

  const handleSave = async (values: { title?: string; version?: string; isActive?: boolean }) => {
    if (!template || template.replace(/<[^>]*>/g, "").trim().length === 0) {
      message.error("Please input digital contract");
      return;
    }
    setSaving(true);
    try {
      const res = await bffProxy("order/digital-contract", {
        method: "POST",
        body: {
          ...(existingId ? { digitalContractId: existingId } : {}),
          title: values.title ?? "LODBOD Standard Freight Carriage & Liability Agreement",
          version: values.version ?? "2.5",
          isActive: values.isActive ?? true,
          template,
        },
      });
      if (res.success) {
        message.success("Digital Contract Updated");
        router.push("/digital-contract");
      } else {
        message.error(res.error?.message ?? "Unable to update digital contract, Please try again!");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Customize Digital Contract"
        subtitle="Edit the digital freight carriage template and insert dynamic shipment tags."
        backHref="/digital-contract"
        breadcrumbs={[
          { title: "Digital Contract", href: "/digital-contract" },
          { title: "Customize" },
        ]}
      />

      <Spin spinning={loading}>
        <Card style={{ borderRadius: 10 }}>
          <Form
            form={form}
            layout="vertical"
            onFinish={handleSave}
            initialValues={{
              title: "LODBOD Standard Freight Carriage & Liability Agreement",
              version: "2.5",
              isActive: true,
            }}
          >
            <Row gutter={16}>
              <Col xs={24} md={14}>
                <Form.Item
                  name="title"
                  label="Contract Title"
                  rules={[{ required: true, message: "Title is required" }]}
                >
                  <Input placeholder="Agreement title" />
                </Form.Item>
              </Col>
              <Col xs={12} md={5}>
                <Form.Item
                  name="version"
                  label="Version"
                  rules={[{ required: true, message: "Version is required" }]}
                >
                  <Input placeholder="2.5" />
                </Form.Item>
              </Col>
              <Col xs={12} md={5}>
                <Form.Item name="isActive" label="Active" valuePropName="checked">
                  <Switch />
                </Form.Item>
              </Col>
            </Row>

            <Form.Item label="Customize Digital Contract" required>
              <RichTextEditor
                value={template}
                onChange={setTemplate}
                tags={DIGITAL_CONTRACT_TAGS}
                height={360}
              />
            </Form.Item>

            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
              <Space>
                <Button onClick={() => router.push("/digital-contract")}>Cancel</Button>
                <Button
                  type="primary"
                  htmlType="submit"
                  icon={<SaveOutlined />}
                  loading={saving}
                >
                  Save
                </Button>
              </Space>
            </div>
          </Form>
        </Card>
      </Spin>
    </div>
  );
}

export default DigitalContractFormView;
