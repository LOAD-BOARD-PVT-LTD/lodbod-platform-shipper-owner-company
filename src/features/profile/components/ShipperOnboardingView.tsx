"use client";

import React, { useEffect, useState } from "react";
import {
  Button,
  Card,
  Col,
  Form,
  Input,
  Modal,
  Row,
  Select,
  Space,
  Steps,
  Typography,
} from "antd";
import type { UploadFile } from "antd/es/upload/interface";
import { CheckCircleFilled, ClockCircleOutlined } from "@ant-design/icons";
import { useRouter } from "next/navigation";
import type { UserProfile } from "@/core/contracts/auth";
import { useAppStore } from "@/core/store/useAppStore";
import { color } from "@/core/theme/tokens";
import FileUploadField from "@/features/shared/components/FileUploadField";
import { usePortalGates } from "@/features/shared/components/PortalGateContext";
import { bffFetch, bffProxy } from "@/features/shared/utils/bffClient";
import { serializeUploadFiles } from "./serializeUploadFiles";
import { useAdministrativeDivisions } from "./useAdministrativeDivisions";
import { appMessage as message } from "@/core/theme/feedback";

interface ShipperWizardValues {
  accountCategory: "INDIVIDUAL" | "COMPANY";
  companyName?: string;
  panNumber?: string;
  registrationNumber?: string;
  businessType?: string;
  shippingFrequency?: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  designation?: string;
  provinceId?: number;
  districtId?: number;
  municipalityId?: number;
  streetAddress: string;
}

export function ShipperOnboardingView() {
  const router = useRouter();
  const storeProfile = useAppStore((s) => s.userProfile);
  const setStoreProfile = useAppStore((s) => s.setUserProfile);
  const resetSessionState = useAppStore((s) => s.resetSessionState);
  const { registerGateSlot } = usePortalGates();

  const [form] = Form.useForm<ShipperWizardValues>();
  const [step, setStep] = useState(0);
  const [category, setCategory] = useState<"INDIVIDUAL" | "COMPANY">(
    storeProfile?.user.company?.companyName ? "COMPANY" : "INDIVIDUAL"
  );
  const [submitting, setSubmitting] = useState(false);
  const [successOpen, setSuccessOpen] = useState(false);

  // Controlled Step 1 FileUploadField states
  const [panFiles, setPanFiles] = useState<UploadFile[]>([]);
  const [registrationFiles, setRegistrationFiles] = useState<UploadFile[]>([]);
  const [logoFiles, setLogoFiles] = useState<UploadFile[]>([]);

  const {
    provinces,
    districts,
    municipalities,
    setProvinceId,
    setDistrictId,
  } = useAdministrativeDivisions(
    storeProfile?.userAddress?.provinceId,
    storeProfile?.userAddress?.districtId
  );

  useEffect(() => {
    registerGateSlot("hideSidebar", true);
    return () => {
      registerGateSlot("hideSidebar", false);
    };
  }, [registerGateSlot]);

  useEffect(() => {
    if (!storeProfile) return;
    const u = storeProfile.user;
    const addr = storeProfile.userAddress;
    form.setFieldsValue({
      accountCategory: u.company?.companyName ? "COMPANY" : "INDIVIDUAL",
      companyName: u.company?.companyName ?? "",
      panNumber: u.company?.panNumber ?? "",
      registrationNumber: u.company?.registrationNumber ?? "",
      shippingFrequency: "DAILY",
      firstName: u.firstName,
      middleName: u.middleName ?? "",
      lastName: u.lastName,
      provinceId: addr?.provinceId,
      districtId: addr?.districtId,
      municipalityId: addr?.municipalityId,
      streetAddress: addr?.streetAddress ?? u.address ?? "",
    });
  }, [storeProfile, form]);

  const user = storeProfile?.user;
  const isUnapproved = Boolean(user && !user.isApproved);

  const handleLogout = async () => {
    await bffFetch("auth/logout", { method: "POST" });
    resetSessionState();
    router.replace("/login");
  };

  const handleNextStep = async () => {
    try {
      await form.validateFields();
      setStep((s) => Math.min(2, s + 1));
    } catch {
      // AntD displays inline field validation errors
    }
  };

  const handleSkip = async () => {
    setSubmitting(true);
    try {
      const userId = storeProfile?.user.userId ?? 0;
      const res = await bffProxy<UserProfile | { updated?: boolean }>(
        `users/additional-information/${userId}`,
        {
          method: "PUT",
          body: { isAdditionalInfoSkipped: true },
        }
      );
      if (res.success && storeProfile) {
        if (res.data && "user" in res.data) {
          setStoreProfile(res.data);
        } else {
          setStoreProfile({
            ...storeProfile,
            user: {
              ...storeProfile.user,
              isAdditionalInfoSkipped: true,
            },
          });
        }
      }
      message.info("You can complete your additional information anytime from My Profile.");
      router.push("/");
    } finally {
      setSubmitting(false);
    }
  };

  const handleFinish = async () => {
    const vals = form.getFieldsValue(true) as ShipperWizardValues;
    const userId = storeProfile?.user.userId ?? 0;
    const selectedProvince = provinces.find((p) => p.id === vals.provinceId);
    const selectedDistrict = districts.find((d) => d.id === vals.districtId);
    const selectedMunicipality = municipalities.find(
      (m) => m.id === vals.municipalityId
    );

    const payload = {
      shipperCategory: category,
      firstName: vals.firstName?.trim(),
      middleName: vals.middleName?.trim() || null,
      lastName: vals.lastName?.trim(),
      designation: vals.designation?.trim() || undefined,
      businessType: vals.businessType,
      shippingFrequency: vals.shippingFrequency,
      panNumber: vals.panNumber?.trim(),
      registrationNumber: vals.registrationNumber?.trim(),
      address: vals.streetAddress?.trim(),
      isAdditionalInfoSkipped: false,
      userAddress: {
        provinceId: vals.provinceId,
        provinceName: selectedProvince?.name,
        districtId: vals.districtId,
        districtName: selectedDistrict?.name,
        municipalityId: vals.municipalityId,
        municipalityName: selectedMunicipality?.name,
        streetAddress: vals.streetAddress?.trim(),
      },
      documents: {
        panVat: serializeUploadFiles(panFiles),
        registration: serializeUploadFiles(registrationFiles),
        companyLogo: serializeUploadFiles(logoFiles),
      },
      ...(category === "COMPANY"
        ? {
            company: {
              ...(storeProfile?.user.company ?? {}),
              companyName: vals.companyName?.trim(),
              panNumber: vals.panNumber?.trim(),
              registrationNumber: vals.registrationNumber?.trim(),
              businessType: vals.businessType,
              shippingFrequency: vals.shippingFrequency,
              address: vals.streetAddress?.trim(),
            },
          }
        : {}),
    };

    setSubmitting(true);
    try {
      const res = await bffProxy<UserProfile | { updated?: boolean }>(
        `users/additional-information/${userId}`,
        {
          method: "PUT",
          body: payload,
        }
      );

      if (!res.success) {
        message.error(res.error?.message || "Failed to save additional information.");
        return;
      }

      if (res.data && "user" in res.data) {
        setStoreProfile(res.data);
      } else if (storeProfile) {
        setStoreProfile({
          ...storeProfile,
          user: {
            ...storeProfile.user,
            firstName: vals.firstName?.trim() || storeProfile.user.firstName,
            middleName: vals.middleName?.trim() || null,
            lastName: vals.lastName?.trim() || storeProfile.user.lastName,
            address: vals.streetAddress?.trim() || storeProfile.user.address,
            isAdditionalInfoSkipped: false,
            company:
              category === "COMPANY"
                ? {
                    ...(storeProfile.user.company ?? {}),
                    companyName: vals.companyName?.trim(),
                    panNumber: vals.panNumber?.trim(),
                    registrationNumber: vals.registrationNumber?.trim(),
                    address: vals.streetAddress?.trim(),
                  }
                : storeProfile.user.company,
          },
          userAddress: {
            provinceId: vals.provinceId,
            provinceName: selectedProvince?.name,
            districtId: vals.districtId,
            districtName: selectedDistrict?.name,
            municipalityId: vals.municipalityId,
            municipalityName: selectedMunicipality?.name,
            streetAddress: vals.streetAddress?.trim(),
          },
        });
      }

      setSuccessOpen(true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ maxWidth: 960, margin: "0 auto", padding: "12px 0 36px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 20,
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div>
          <img
            src="/images/lodbodlogo.png"
            alt="LODBOD"
            style={{ width: 112, marginBottom: 8 }}
          />
          <Typography.Title level={2} style={{ margin: 0, color: color.TEXT_COLOR }}>
            Additional Information Required
          </Typography.Title>
          <Typography.Text style={{ color: color.TEXT }}>
            Complete your shipper profile to create freight orders and accept carrier bids.
          </Typography.Text>
        </div>

        <Button onClick={() => void handleSkip()} loading={submitting}>
          Skip for Now
        </Button>
      </div>

      <Card style={{ borderRadius: 12, borderColor: color.BORDER_GREY }}>
        <Steps
          current={step}
          style={{ marginBottom: 28 }}
          items={[
            {
              title: category === "COMPANY" ? "Company Setup" : "Personal Setup",
            },
            { title: "Documents" },
            { title: "Address Information" },
          ]}
        />

        <Form
          form={form}
          layout="vertical"
          onFinish={() => void handleFinish()}
          requiredMark={false}
        >
          {step === 0 && (
            <>
              <Form.Item
                name="accountCategory"
                label="Account Category"
                rules={[{ required: true }]}
              >
                <Select
                  size="large"
                  onChange={(v: "INDIVIDUAL" | "COMPANY") => setCategory(v)}
                  options={[
                    { value: "INDIVIDUAL", label: "Individual" },
                    { value: "COMPANY", label: "Company" },
                  ]}
                />
              </Form.Item>

              {category === "COMPANY" && (
                <Row gutter={16}>
                  <Col xs={24} sm={12}>
                    <Form.Item
                      name="companyName"
                      label="Company Name"
                      rules={[{ required: true, message: "Company name is required" }]}
                    >
                      <Input size="large" placeholder="Enter company name" />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Form.Item name="businessType" label="Business Type">
                      <Select
                        size="large"
                        placeholder="Select business type"
                        options={[
                          { value: "MANUFACTURING", label: "Manufacturing" },
                          { value: "TRADING", label: "Trading & Distribution" },
                          { value: "FMCG", label: "FMCG / Retail" },
                          { value: "CONSTRUCTION", label: "Construction Materials" },
                        ]}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Form.Item name="panNumber" label="PAN / VAT Number">
                      <Input size="large" placeholder="9-digit PAN/VAT" />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Form.Item name="registrationNumber" label="Company Registration No.">
                      <Input size="large" placeholder="Registration number" />
                    </Form.Item>
                  </Col>
                </Row>
              )}

              <Row gutter={16}>
                <Col xs={24} sm={8}>
                  <Form.Item
                    name="firstName"
                    label="First Name"
                    rules={[{ required: true, message: "Required" }]}
                  >
                    <Input size="large" />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={8}>
                  <Form.Item name="middleName" label="Middle Name">
                    <Input size="large" />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={8}>
                  <Form.Item
                    name="lastName"
                    label="Last Name"
                    rules={[{ required: true, message: "Required" }]}
                  >
                    <Input size="large" />
                  </Form.Item>
                </Col>
              </Row>

              <Row gutter={16}>
                <Col xs={24} sm={12}>
                  <Form.Item name="shippingFrequency" label="Shipping Frequency">
                    <Select
                      size="large"
                      options={[
                        { value: "DAILY", label: "Daily" },
                        { value: "WEEKLY", label: "Weekly" },
                        { value: "MONTHLY", label: "Monthly" },
                        { value: "OCCASIONAL", label: "Occasional" },
                      ]}
                    />
                  </Form.Item>
                </Col>
                {category === "COMPANY" && (
                  <Col xs={24} sm={12}>
                    <Form.Item name="designation" label="Designation">
                      <Input size="large" placeholder="e.g., Supply Chain Manager" />
                    </Form.Item>
                  </Col>
                )}
              </Row>
            </>
          )}

          {step === 1 && (
            <Row gutter={[16, 16]}>
              <Col xs={24} sm={12}>
                <Card size="small" title="PAN / VAT Document">
                  <FileUploadField
                    label="Upload PAN/VAT"
                    maxFiles={1}
                    value={panFiles}
                    onChange={setPanFiles}
                  />
                </Card>
              </Col>
              {category === "COMPANY" && (
                <>
                  <Col xs={24} sm={12}>
                    <Card size="small" title="Company Registration Certificate">
                      <FileUploadField
                        label="Upload Registration Doc"
                        maxFiles={1}
                        value={registrationFiles}
                        onChange={setRegistrationFiles}
                      />
                    </Card>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Card size="small" title="Company Logo">
                      <FileUploadField
                        label="Upload Logo"
                        accept=".png,.jpg,.jpeg"
                        maxFiles={1}
                        value={logoFiles}
                        onChange={setLogoFiles}
                      />
                    </Card>
                  </Col>
                </>
              )}
            </Row>
          )}

          {step === 2 && (
            <Row gutter={16}>
              <Col xs={24} sm={8}>
                <Form.Item
                  name="provinceId"
                  label="Province"
                  rules={[{ required: true, message: "Select a province" }]}
                >
                  <Select
                    size="large"
                    placeholder="Select province"
                    options={provinces.map((p) => ({ value: p.id, label: p.name }))}
                    onChange={(val: number) => {
                      setProvinceId(val);
                      setDistrictId(undefined);
                      form.setFieldsValue({ districtId: undefined, municipalityId: undefined });
                    }}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} sm={8}>
                <Form.Item
                  name="districtId"
                  label="District"
                  rules={[{ required: true, message: "Select a district" }]}
                >
                  <Select
                    size="large"
                    placeholder="Select district"
                    options={districts.map((d) => ({ value: d.id, label: d.name }))}
                    onChange={(val: number) => {
                      setDistrictId(val);
                      form.setFieldsValue({ municipalityId: undefined });
                    }}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} sm={8}>
                <Form.Item
                  name="municipalityId"
                  label="Local Level / Municipality"
                  rules={[{ required: true, message: "Select local level" }]}
                >
                  <Select
                    size="large"
                    placeholder="Select municipality"
                    options={municipalities.map((m) => ({ value: m.id, label: m.name }))}
                  />
                </Form.Item>
              </Col>
              <Col span={24}>
                <Form.Item
                  name="streetAddress"
                  label="Street Address"
                  rules={[{ required: true, message: "Street address is required" }]}
                >
                  <Input size="large" placeholder="e.g., Kalanki Chowk, Ward 14" />
                </Form.Item>
              </Col>
            </Row>
          )}

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              marginTop: 24,
            }}
          >
            <Button disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>
              Previous
            </Button>
            <Space>
              {step < 2 ? (
                <Button type="primary" size="large" onClick={() => void handleNextStep()}>
                  Next
                </Button>
              ) : (
                <Button
                  type="primary"
                  size="large"
                  htmlType="submit"
                  loading={submitting}
                >
                  Save &amp; Continue
                </Button>
              )}
            </Space>
          </div>
        </Form>
      </Card>

      <Modal
        open={successOpen}
        onCancel={() => {
          setSuccessOpen(false);
          router.push("/");
        }}
        footer={
          <Button
            type="primary"
            size="large"
            block
            onClick={() => {
              setSuccessOpen(false);
              router.push("/");
            }}
          >
            Go to Dashboard
          </Button>
        }
        centered
      >
        <div style={{ textAlign: "center", padding: "12px 0" }}>
          <CheckCircleFilled style={{ fontSize: 52, color: color.SUCCESS, marginBottom: 12 }} />
          <Typography.Title level={4}>Additional Information Saved</Typography.Title>
          <Typography.Paragraph style={{ color: color.TEXT, margin: 0 }}>
            Your shipper profile has been updated successfully.
          </Typography.Paragraph>
        </div>
      </Modal>

      <Modal
        open={isUnapproved}
        closable={false}
        maskClosable={false}
        width={440}
        centered
        footer={
          <Button type="primary" block size="large" onClick={() => void handleLogout()}>
            Log Out
          </Button>
        }
      >
        <div style={{ textAlign: "center", padding: "12px 0" }}>
          <ClockCircleOutlined style={{ fontSize: 50, color: color.WARNING, marginBottom: 12 }} />
          <Typography.Title level={4}>Account Approval Pending</Typography.Title>
          <Typography.Paragraph style={{ color: color.TEXT, margin: 0 }}>
            Your account is under review. Our support representative will contact you for
            verification. For further information, please contact +977 9766388646.
          </Typography.Paragraph>
        </div>
      </Modal>
    </div>
  );
}

export default ShipperOnboardingView;
