"use client";

import React, { useEffect, useState } from "react";
import { SaveOutlined } from "@ant-design/icons";
import { Button, Card, Form, Space, Spin } from "antd";
import { useRouter } from "next/navigation";
import { appMessage as message } from "@/core/theme/feedback";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "@/features/shared/utils/dataUtils";
import RichTextEditor from "./RichTextEditor";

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

function normalizeSlug(rawType: string): "shipper" | "vehicle-owner" {
  return rawType.toLowerCase().includes("owner") ? "vehicle-owner" : "shipper";
}

export function ContractFormView({ type }: { type: string }) {
  const router = useRouter();
  const [form] = Form.useForm();
  const contractType = normalizeSlug(type);

  const [loading, setLoading] = useState(true);
  const [existingId, setExistingId] = useState<number | undefined>(undefined);
  const [template, setTemplate] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    const wantedType = contractType === "vehicle-owner" ? "VEHICLE_OWNER" : "SHIPPER";
    bffProxy<unknown>("order/contract", { query: { type: contractType } })
      .then((res) => {
        if (!active) return;
        if (!res.success) {
          message.error(res.error?.message ?? "Failed to load contract template.");
          return;
        }
        if (!res.data) return;
        const list = unwrapList<Record<string, unknown>>(res.data, [
          "items",
          "contracts",
          "data",
        ]);
        const typedFromList =
          list.find((c) => {
            const ct = String(c.contractType ?? c.type ?? "")
              .toUpperCase()
              .replace(/-/g, "_");
            return ct === wantedType;
          }) ?? null;

        const singleObj =
          !typedFromList && !Array.isArray(res.data) && typeof res.data === "object"
            ? (() => {
                const o = res.data as Record<string, unknown>;
                const ct = String(o.contractType ?? o.type ?? "")
                  .toUpperCase()
                  .replace(/-/g, "_");
                return !ct || ct === wantedType ? o : null;
              })()
            : null;

        const matched = typedFromList ?? singleObj;
        if (matched) {
          if (matched.contractId) setExistingId(Number(matched.contractId));
          const tpl = typeof matched.template === "string" ? matched.template : "";
          setTemplate(tpl);
          form.setFieldsValue({ template: tpl });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [contractType, form]);

  const handleSubmit = async () => {
    if (!template || template.replace(/<[^>]*>/g, "").trim().length === 0) {
      message.error("Please input contract content.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await bffProxy("order/contract", {
        method: "POST",
        body: {
          ...(existingId ? { contractId: existingId } : {}),
          type: contractType,
          contractType: contractType === "vehicle-owner" ? "VEHICLE_OWNER" : "SHIPPER",
          template,
        },
      });
      if (res.success) {
        message.success("Contract Updated");
        router.push("/contract");
      } else {
        message.error(res.error?.message ?? "Unable to update contract, Please try again!");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={`Customize ${contractType === "vehicle-owner" ? "Vehicle Owner" : "Shipper"} Contract`}
        subtitle="Edit contract terms and insert dynamic party and validity tags."
        backHref="/contract"
        breadcrumbs={[
          { title: "Contract", href: "/contract" },
          { title: "Customize Contract" },
        ]}
      />

      <Spin spinning={loading}>
        <Card style={{ borderRadius: 10 }}>
          <Form form={form} layout="vertical" onFinish={handleSubmit}>
            <Form.Item label="Customize Contract" required>
              <RichTextEditor
                value={template}
                onChange={(html) => {
                  setTemplate(html);
                  form.setFieldValue("template", html);
                }}
                tags={CONTRACT_TAGS}
                height={380}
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

export default ContractFormView;
