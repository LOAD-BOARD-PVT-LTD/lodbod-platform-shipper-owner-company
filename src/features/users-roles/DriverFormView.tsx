"use client";

import React, { useEffect, useState } from "react";
import { Button, Card, Col, Form, Input, Row, Select, Space, Spin, Tabs } from "antd";
import type { UploadFile } from "antd/es/upload/interface";
import { useRouter } from "next/navigation";
import type { DriverDto } from "@/core/contracts/domain";
import FileUploadField from "@/features/shared/components/FileUploadField";
import NepaliDateInput from "@/features/shared/components/NepaliDateInput";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { appMessage as message } from "@/core/theme/feedback";

export function DriverFormView({ driverId }: { driverId?: string }) {
  const router = useRouter();
  const isEdit = Boolean(driverId);
  const [form] = Form.useForm();
  const [activeTab, setActiveTab] = useState("personal");
  const [licenseExpiry, setLicenseExpiry] = useState<string | null>(null);
  const [licenseFiles, setLicenseFiles] = useState<UploadFile[]>([]);
  const [citizenshipFiles, setCitizenshipFiles] = useState<UploadFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isEdit) return;
    const load = async () => {
      setLoading(true);
      try {
        const res = await bffProxy<DriverDto>(`users/driver/${driverId}`);
        if (res.success && res.data) {
          const d = res.data;
          form.setFieldsValue({
            firstName: d.firstName,
            middleName: d.middleName ?? "",
            lastName: d.lastName,
            email: d.email ?? "",
            contactNumber: d.contactNumber,
            licenseNumber: d.licenseNumber,
            citizenshipNumber: d.citizenshipNumber ?? "",
            status: d.status,
          });
          setLicenseExpiry(d.licenseExpiry ?? null);
        }
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [isEdit, driverId, form]);

  const handleSubmit = async () => {
    try {
      const vals = await form.validateFields();
      setSubmitting(true);
      const body = {
        ...vals,
        licenseExpiry,
        licenseDocumentCount: licenseFiles.length,
        citizenshipDocumentCount: citizenshipFiles.length,
      };
      const res = await bffProxy(isEdit ? `users/driver/${driverId}` : "users/driver", {
        method: isEdit ? "PUT" : "POST",
        body,
      });
      if (res.success) {
        message.success(
          isEdit
            ? "Driver updated successfully."
            : "Driver created and invitation sent."
        );
        router.push("/driver");
      } else {
        message.error(res.error?.message ?? "Failed to save driver.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={isEdit ? "Edit Driver" : "Create Driver"}
        subtitle="Provide personal information and driver license / citizenship documents"
        showBack
        backHref="/driver"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Drivers", href: "/driver" },
          { title: isEdit ? "Edit" : "Create" },
        ]}
      />

      <Spin spinning={loading}><Card style={{ maxWidth: 880, borderRadius: 10 }}>
        <Form
          form={form}
          layout="vertical"
          initialValues={{ status: "ACTIVE" }}
        >
          <Tabs
            activeKey={activeTab}
            onChange={setActiveTab}
            items={[
              {
                key: "personal",
                label: "Personal Details",
                children: (
                  <>
                    <Row gutter={16}>
                      <Col xs={24} md={8}>
                        <Form.Item
                          name="firstName"
                          label="First Name"
                          rules={[{ required: true, message: "First name is required" }]}
                        >
                          <Input placeholder="Ramesh" />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={8}>
                        <Form.Item name="middleName" label="Middle Name">
                          <Input placeholder="Optional" />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={8}>
                        <Form.Item
                          name="lastName"
                          label="Last Name"
                          rules={[{ required: true, message: "Last name is required" }]}
                        >
                          <Input placeholder="Gurung" />
                        </Form.Item>
                      </Col>
                    </Row>

                    <Row gutter={16}>
                      <Col xs={24} md={12}>
                        <Form.Item
                          name="contactNumber"
                          label="Mobile Number"
                          rules={[
                            { required: true, message: "Contact number is required" },
                            { pattern: /^[0-9]{10}$/, message: "Enter 10 digits" },
                          ]}
                        >
                          <Input placeholder="98XXXXXXXX" />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={12}>
                        <Form.Item
                          name="email"
                          label="Email (Optional)"
                          rules={[{ type: "email", message: "Invalid email" }]}
                        >
                          <Input placeholder="driver@lodbod.test" />
                        </Form.Item>
                      </Col>
                    </Row>

                    <Row gutter={16}>
                      <Col xs={24} md={12}>
                        <Form.Item
                          name="licenseNumber"
                          label="Driving License Number"
                          rules={[{ required: true, message: "License number is required" }]}
                        >
                          <Input placeholder="03-04-00981234" />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={12}>
                        <Form.Item label="License Expiry Date (AD / BS)">
                          <NepaliDateInput
                            value={licenseExpiry}
                            onChange={(ad) => setLicenseExpiry(ad)}
                          />
                        </Form.Item>
                      </Col>
                    </Row>

                    <Row gutter={16}>
                      <Col xs={24} md={12}>
                        <Form.Item name="citizenshipNumber" label="Citizenship Number">
                          <Input placeholder="27-01-75-01923" />
                        </Form.Item>
                      </Col>
                      <Col xs={24} md={12}>
                        <Form.Item name="status" label="Status">
                          <Select
                            options={[
                              { label: "Active", value: "ACTIVE" },
                              { label: "Pending", value: "PENDING" },
                              { label: "Inactive", value: "INACTIVE" },
                            ]}
                          />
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
                      <Form.Item label="Driving License Copy (Front & Back)">
                        <FileUploadField
                          value={licenseFiles}
                          onChange={setLicenseFiles}
                          maxFiles={2}
                          label="Upload License"
                        />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={12}>
                      <Form.Item label="Citizenship Document">
                        <FileUploadField
                          value={citizenshipFiles}
                          onChange={setCitizenshipFiles}
                          maxFiles={2}
                          label="Upload Citizenship"
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                ),
              },
            ]}
          />

          <Space style={{ marginTop: 16 }}>
            <Button onClick={() => router.push("/driver")}>Cancel</Button>
            {activeTab === "personal" ? (
              <Button type="primary" onClick={() => setActiveTab("documents")}>
                Next: Documents
              </Button>
            ) : (
              <Button
                type="primary"
                loading={submitting}
                onClick={() => void handleSubmit()}
              >
                {isEdit ? "Update Driver" : "Create Driver"}
              </Button>
            )}
          </Space>
        </Form>
      </Card></Spin>
    </div>
  );
}

export default DriverFormView;
