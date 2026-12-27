"use client";

import React, { useEffect, useState } from "react";
import { Button, Card, Col, Form, Input, Radio, Row, Space, Spin, Switch, Tabs } from "antd";
import type { UploadFile } from "antd/es/upload/interface";
import { useRouter } from "next/navigation";
import type { ShipperDto } from "@/core/contracts/domain";
import FileUploadField from "@/features/shared/components/FileUploadField";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { appMessage as message } from "@/core/theme/feedback";

export function ShipperFormView({ shipperId }: { shipperId?: string }) {
  const router = useRouter();
  const isEdit = Boolean(shipperId);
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
        const res = await bffProxy<ShipperDto>(`users/get-user/${shipperId}`);
        if (res.success && res.data) {
          const s = res.data;
          form.setFieldsValue({
            companyName: s.companyName,
            contactPersonName: s.contactPersonName,
            email: s.email,
            contactNumber: s.contactNumber,
            panNumber: s.panNumber ?? "",
            address: s.address ?? "",
            tripAccess: s.tripAccess ?? true,
            isApproved: s.isApproved,
          });
        }
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [isEdit, shipperId, form]);

  const handleSubmit = async () => {
    try {
      const vals = await form.validateFields();
      setSubmitting(true);
      const res = isEdit
        ? await bffProxy("users/shippers", {
            method: "PUT",
            body: {
              ...vals,
              userId: Number(shipperId),
              shipperId: Number(shipperId),
              shipperCategory: businessType,
              documentsUploaded: regFiles.length + panFiles.length,
            },
          })
        : await bffProxy("auth/shipper-signup", {
            method: "POST",
            body: {
              ...vals,
              shipperCategory: businessType,
              documentsUploaded: regFiles.length + panFiles.length,
            },
          });
      if (res.success) {
        message.success(
          isEdit
            ? "Shipper updated successfully."
            : "Shipper created and onboarding link sent."
        );
        router.push("/shipper");
      } else {
        message.error(res.error?.message ?? "Failed to save shipper.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={isEdit ? "Edit Shipper" : "Create Shipper"}
        subtitle="Enter consignor details, PAN registration, and compliance documents"
        showBack
        backHref="/shipper"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Shippers", href: "/shipper" },
          { title: isEdit ? "Edit" : "Create" },
        ]}
      />

      <Spin spinning={loading}><Card style={{ maxWidth: 880, borderRadius: 10 }}>
        <Form
          form={form}
          layout="vertical"
          initialValues={{ tripAccess: true, isApproved: true }}
        >
          <Form.Item label="Account Type">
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
                      <Col xs={24} md={12}>
                        <Form.Item
                          name="companyName"
                          label={businessType === "COMPANY" ? "Company Name" : "Full Name"}
                          rules={[{ required: true, message: "Name is required" }]}
                        >
                          <Input placeholder="Himalayan Cement & Steel Distributors" />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={12}>
                        <Form.Item
                          name="contactPersonName"
                          label="Contact Person"
                          rules={[{ required: true, message: "Contact person is required" }]}
                        >
                          <Input placeholder="Sita Shrestha" />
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
                          <Input placeholder="shipper@company.com" />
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
                        <Form.Item name="panNumber" label="PAN / VAT Number">
                          <Input placeholder="304567891" />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={12}>
                        <Form.Item name="address" label="Business Address">
                          <Input placeholder="Kalanki, Kathmandu" />
                        </Form.Item>
                      </Col>
                    </Row>

                    <Row gutter={16}>
                      <Col xs={24} md={12}>
                        <Form.Item
                          name="tripAccess"
                          label="Trip Tracking Access"
                          valuePropName="checked"
                        >
                          <Switch checkedChildren="Enabled" unCheckedChildren="Disabled" />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={12}>
                        <Form.Item
                          name="isApproved"
                          label="Account Approved"
                          valuePropName="checked"
                        >
                          <Switch checkedChildren="Approved" unCheckedChildren="Pending" />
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
                      <Form.Item
                        label={
                          businessType === "COMPANY"
                            ? "Company Registration Certificate"
                            : "Citizenship Document"
                        }
                      >
                        <FileUploadField
                          value={regFiles}
                          onChange={setRegFiles}
                          maxFiles={2}
                          label="Upload Registration"
                        />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={12}>
                      <Form.Item label="PAN / Tax Clearance Certificate">
                        <FileUploadField
                          value={panFiles}
                          onChange={setPanFiles}
                          maxFiles={2}
                          label="Upload PAN Certificate"
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                ),
              },
            ]}
          />

          <Space style={{ marginTop: 16 }}>
            <Button onClick={() => router.push("/shipper")}>Cancel</Button>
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
                {isEdit ? "Update Shipper" : "Create Shipper"}
              </Button>
            )}
          </Space>
        </Form>
      </Card></Spin>
    </div>
  );
}

export default ShipperFormView;
