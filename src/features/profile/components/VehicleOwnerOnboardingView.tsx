"use client";

import React, { useEffect, useState } from "react";
import {
  Button,
  Card,
  Checkbox,
  Col,
  DatePicker,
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
import dayjs from "dayjs";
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

interface VehicleOwnerWizardValues {
  vehicleOwnerCategory: "INDIVIDUAL" | "COMPANY";
  companyName?: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  email?: string;
  contactNumber?: string;
  panNumber?: string;
  citizenshipNumber?: string;
  licenseNumber?: string;
  licenseExpiryDate?: dayjs.Dayjs | string | null;
  registrationNumber?: string;
  provinceId?: number;
  districtId?: number;
  municipalityId?: number;
  streetAddress: string;
  paymentMethods?: string[];
}

export function VehicleOwnerOnboardingView() {
  const router = useRouter();
  const storeProfile = useAppStore((s) => s.userProfile);
  const setStoreProfile = useAppStore((s) => s.setUserProfile);
  const resetSessionState = useAppStore((s) => s.resetSessionState);
  const { registerGateSlot } = usePortalGates();

  const [form] = Form.useForm<VehicleOwnerWizardValues>();
  const [step, setStep] = useState(0);
  const [category, setCategory] = useState<"INDIVIDUAL" | "COMPANY">(
    storeProfile?.user.company?.companyName ? "COMPANY" : "INDIVIDUAL"
  );
  const [submitting, setSubmitting] = useState(false);
  const [successOpen, setSuccessOpen] = useState(false);

  // Controlled Step 1 FileUploadField states
  const [panFiles, setPanFiles] = useState<UploadFile[]>([]);
  const [licenseFiles, setLicenseFiles] = useState<UploadFile[]>([]);
  const [citizenshipFrontFiles, setCitizenshipFrontFiles] = useState<UploadFile[]>([]);
  const [citizenshipBackFiles, setCitizenshipBackFiles] = useState<UploadFile[]>([]);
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
      vehicleOwnerCategory: u.company?.companyName ? "COMPANY" : "INDIVIDUAL",
      companyName: u.company?.companyName ?? "",
      firstName: u.firstName,
      middleName: u.middleName ?? "",
      lastName: u.lastName,
      email: u.email,
      contactNumber: u.contactNumber,
      panNumber: u.company?.panNumber ?? "",
      registrationNumber: u.company?.registrationNumber ?? "",
      provinceId: addr?.provinceId,
      districtId: addr?.districtId,
      municipalityId: addr?.municipalityId,
      streetAddress: addr?.streetAddress ?? u.address ?? "",
      paymentMethods: ["CONNECT_IPS"],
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
    const vals = form.getFieldsValue(true) as VehicleOwnerWizardValues;
    const userId = storeProfile?.user.userId ?? 0;
    const selectedProvince = provinces.find((p) => p.id === vals.provinceId);
    const selectedDistrict = districts.find((d) => d.id === vals.districtId);
    const selectedMunicipality = municipalities.find(
      (m) => m.id === vals.municipalityId
    );

    const formattedExpiry = vals.licenseExpiryDate
      ? dayjs(vals.licenseExpiryDate).isValid()
        ? dayjs(vals.licenseExpiryDate).format("YYYY-MM-DD")
        : String(vals.licenseExpiryDate)
      : undefined;

    const payload = {
      vehicleOwnerCategory: category,
      firstName: vals.firstName?.trim(),
      middleName: vals.middleName?.trim() || null,
      lastName: vals.lastName?.trim(),
      email: vals.email?.trim() || storeProfile?.user.email,
      contactNumber: vals.contactNumber?.trim() || storeProfile?.user.contactNumber,
      panNumber: vals.panNumber?.trim(),
      citizenshipNumber: vals.citizenshipNumber?.trim(),
      licenseNumber: vals.licenseNumber?.trim(),
      licenseExpiryDate: formattedExpiry,
      registrationNumber: vals.registrationNumber?.trim(),
      paymentMethod: vals.paymentMethods ?? [],
      paymentMethods: vals.paymentMethods ?? [],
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
        license: serializeUploadFiles(licenseFiles),
        citizenshipFront: serializeUploadFiles(citizenshipFrontFiles),
        citizenshipBack: serializeUploadFiles(citizenshipBackFiles),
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
        message.error(res.error?.message || "Failed to update onboarding information.");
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
            Vehicle Owner Additional Information
          </Typography.Title>
          <Typography.Text style={{ color: color.TEXT }}>
            Please fill up the additional information in order to bid on and accept orders.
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
              title: category === "COMPANY" ? "Company Profile" : "Personal Details",
            },
            { title: "KYC & License Documents" },
            { title: "Address & Payment Info" },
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
                name="vehicleOwnerCategory"
                label="Owner Category"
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
                    <Form.Item name="registrationNumber" label="Registration Number">
                      <Input size="large" placeholder="Company registration no." />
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
                  <Form.Item name="panNumber" label="PAN / VAT Number">
                    <Input size="large" placeholder="9-digit PAN/VAT" />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12}>
                  <Form.Item name="citizenshipNumber" label="Citizenship Number">
                    <Input size="large" placeholder="e.g., 27-01-75-01923" />
                  </Form.Item>
                </Col>
              </Row>
            </>
          )}

          {step === 1 && (
            <>
              <Row gutter={16}>
                <Col xs={24} sm={12}>
                  <Form.Item name="licenseNumber" label="Driving License Number">
                    <Input size="large" placeholder="e.g., 03-04-00981234" />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12}>
                  <Form.Item name="licenseExpiryDate" label="License Expiry Date">
                    <DatePicker size="large" style={{ width: "100%" }} />
                  </Form.Item>
                </Col>
              </Row>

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
                <Col xs={24} sm={12}>
                  <Card size="small" title="Driving License Document">
                    <FileUploadField
                      label="Upload License"
                      maxFiles={1}
                      value={licenseFiles}
                      onChange={setLicenseFiles}
                    />
                  </Card>
                </Col>
                {category === "INDIVIDUAL" ? (
                  <>
                    <Col xs={24} sm={12}>
                      <Card size="small" title="Citizenship Front">
                        <FileUploadField
                          label="Upload Front"
                          maxFiles={1}
                          value={citizenshipFrontFiles}
                          onChange={setCitizenshipFrontFiles}
                        />
                      </Card>
                    </Col>
                    <Col xs={24} sm={12}>
                      <Card size="small" title="Citizenship Back">
                        <FileUploadField
                          label="Upload Back"
                          maxFiles={1}
                          value={citizenshipBackFiles}
                          onChange={setCitizenshipBackFiles}
                        />
                      </Card>
                    </Col>
                  </>
                ) : (
                  <>
                    <Col xs={24} sm={12}>
                      <Card size="small" title="Company Registration Document">
                        <FileUploadField
                          label="Upload Registration"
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
            </>
          )}

          {step === 2 && (
            <>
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
                    <Input size="large" placeholder="e.g., Dry Port Road, Birgunj" />
                  </Form.Item>
                </Col>
              </Row>

              <Form.Item name="paymentMethods" label="Preferred Settlement Methods">
                <Checkbox.Group
                  options={[
                    { label: "ConnectIPS", value: "CONNECT_IPS" },
                    { label: "NepalPay", value: "NEPAL_PAY" },
                    { label: "Bank Transfer", value: "BANK_TRANSFER" },
                  ]}
                />
              </Form.Item>
            </>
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
          <Typography.Title level={4}>Additional Information Added</Typography.Title>
          <Typography.Paragraph style={{ color: color.TEXT, margin: 0 }}>
            Your vehicle owner profile has been updated successfully.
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

export default VehicleOwnerOnboardingView;
