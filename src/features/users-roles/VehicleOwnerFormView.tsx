"use client";

import React, { useEffect, useState } from "react";
import { Button, Card, Col, Form, Input, Radio, Row, Space, Spin, Switch, Tabs } from "antd";
import type { UploadFile } from "antd/es/upload/interface";
import { useRouter } from "next/navigation";
import type { VehicleOwnerDto } from "@/core/contracts/domain";
import FileUploadField from "@/features/shared/components/FileUploadField";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { unwrapList } from "./utils";
import { appMessage as message } from "@/core/theme/feedback";

export function VehicleOwnerFormView({ ownerId }: { ownerId?: string }) {
  const router = useRouter();
  const isEdit = Boolean(ownerId);
  const [form] = Form.useForm();
  const [businessType, setBusinessType] = useState<"INDIVIDUAL" | "COMPANY">("COMPANY");
  const [activeTab, setActiveTab] = useState("details");
  const [regFiles, setRegFiles] = useState<UploadFile[]>([]);
  const [panFiles, setPanFiles] = useState<UploadFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isEdit) return;
    const load = async () => {
      setLoading(true);
      try {
        const res = await bffProxy<VehicleOwnerDto[]>("auth/vehicle-owners");
        if (res.success && res.data) {
          const list = unwrapList<VehicleOwnerDto>(res.data, ["vehicleOwners"]);
          const found = list.find(
            (o) =>
              String(o.vehicleOwnerId) === String(ownerId) ||
              String(o.userId) === String(ownerId)
          );
          if (found) {
            if (!found.companyName) setBusinessType("INDIVIDUAL");
            form.setFieldsValue({
              companyName: found.companyName ?? "",
              fullName: found.fullName,
              email: found.email,
              contactNumber: found.contactNumber,
              panNumber: found.panNumber ?? "",
              isApproved: found.isApproved,
              tqmsVerified: found.tqmsVerified ?? false,
            });
          }
        }
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [isEdit, ownerId, form]);

  const handleSubmit = async () => {
    try {
      const vals = await form.validateFields();
      setSubmitting(true);
      const res = await bffProxy(
        isEdit ? `users/${ownerId}` : "auth/vehicle-owner-signup",
        {
          method: isEdit ? "PUT" : "POST",
          body: {
            ...vals,
            vehicleOwnerCategory: businessType,
            documentsUploaded: regFiles.length + panFiles.length,
          },
        }
      );
      if (res.success) {
        message.success(
          isEdit
            ? "Vehicle owner updated successfully."
            : "Vehicle owner created and invitation sent."
        );
        router.push("/vehicle-owner");
      } else {
        message.error(res.error?.message ?? "Failed to save vehicle owner.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={isEdit ? "Edit Vehicle Owner" : "Create Vehicle Owner"}
        subtitle="Configure carrier identity, PAN details, and TQMS compliance documents"
        showBack
        backHref="/vehicle-owner"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Vehicle Owners", href: "/vehicle-owner" },
          { title: isEdit ? "Edit" : "Create" },
        ]}
      />

      <Spin spinning={loading}><Card style={{ maxWidth: 880, borderRadius: 10 }}>
        <Form
          form={form}
          layout="vertical"
          initialValues={{ isApproved: true, tqmsVerified: true }}
        >
          <Form.Item label="Account Category">
            <Radio.Group
              value={businessType}
              onChange={(e) => setBusinessType(e.target.value)}
            >
              <Radio.Button value="COMPANY">Company</Radio.Button>
              <Radio.Button value="INDIVIDUAL">Individual</Radio.Button>
            </Radio.Group>
          </Form.Item>

          <Tabs
            activeKey={activeTab}
            onChange={setActiveTab}
            items={[
              {
                key: "details",
                label: businessType === "INDIVIDUAL" ? "Personal Details" : "Company Details",
                children: (
                  <>
                    <Row gutter={16}>
                      {businessType === "COMPANY" && (
                        <Col xs={24} md={12}>
                          <Form.Item
                            name="companyName"
                            label="Company Name"
                            rules={[{ required: true, message: "Company name is required" }]}
                          >
                            <Input placeholder="Narayani Freight Carriers" />
                          </Form.Item>
                        </Col>
                      )}
                      <Col xs={24} md={businessType === "COMPANY" ? 12 : 24}>
                        <Form.Item
                          name="fullName"
                          label="Authorized Person / Owner Name"
                          rules={[{ required: true, message: "Owner name is required" }]}
                        >
                          <Input placeholder="Bikash Thapa" />
                        </Form.Item>
                      </Col>
                    </Row>

                    <Row gutter={16}>
                      <Col xs={24} md={12}>
                        <Form.Item
                          name="email"
                          label="Email"
                          rules={[
                            { required: true, message: "Email is required" },
                            { type: "email", message: "Invalid email" },
                          ]}
                        >
                          <Input placeholder="owner@carrier.com" />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={12}>
                        <Form.Item
                          name="contactNumber"
                          label="Contact Number"
                          rules={[
                            { required: true, message: "Contact number is required" },
                            { pattern: /^[0-9]{10}$/, message: "Enter 10 digits" },
                          ]}
                        >
                          <Input placeholder="98XXXXXXXX" />
                        </Form.Item>
                      </Col>
                    </Row>

                    <Row gutter={16}>
                      <Col xs={24} md={12}>
                        <Form.Item name="panNumber" label="PAN Number">
                          <Input placeholder="502349876" />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={6}>
                        <Form.Item
                          name="isApproved"
                          label="Approved"
                          valuePropName="checked"
                        >
                          <Switch checkedChildren="Yes" unCheckedChildren="No" />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={6}>
                        <Form.Item
                          name="tqmsVerified"
                          label="TQMS Verified"
                          valuePropName="checked"
                        >
                          <Switch checkedChildren="Verified" unCheckedChildren="Pending" />
                        </Form.Item>
                      </Col>
                    </Row>
                  </>
                ),
              },
              {
                key: "documents",
                label: "Documents",
                children: (
                  <Row gutter={[16, 16]}>
                    <Col xs={24} md={12}>
                      <Form.Item label="Registration / Citizenship Document">
                        <FileUploadField
                          value={regFiles}
                          onChange={setRegFiles}
                          maxFiles={2}
                          label="Upload Document"
                        />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={12}>
                      <Form.Item label="PAN / Tax Certificate">
                        <FileUploadField
                          value={panFiles}
                          onChange={setPanFiles}
                          maxFiles={2}
                          label="Upload PAN"
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                ),
              },
            ]}
          />

          <Space style={{ marginTop: 16 }}>
            <Button onClick={() => router.push("/vehicle-owner")}>Cancel</Button>
            {activeTab === "details" ? (
              <Button type="primary" onClick={() => setActiveTab("documents")}>
                Next: Documents
              </Button>
            ) : (
              <Button
                type="primary"
                loading={submitting}
                onClick={() => void handleSubmit()}
              >
                {isEdit ? "Update Vehicle Owner" : "Create Vehicle Owner"}
              </Button>
            )}
          </Space>
        </Form>
      </Card></Spin>
    </div>
  );
}

export default VehicleOwnerFormView;
