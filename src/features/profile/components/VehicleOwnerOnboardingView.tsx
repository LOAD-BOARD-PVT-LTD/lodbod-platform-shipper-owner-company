"use client";

import React, { useEffect, useState } from "react";
import {
  Button,
  Card,
  Col,
  DatePicker,
  Form,
  Input,
  List,
  Modal,
  Row,
  Select,
  Space,
  Steps,
  Table,
  Tabs,
  Tag,
  Typography,
} from "antd";
import type { UploadFile } from "antd/es/upload/interface";
import {
  CheckCircleFilled,
  ClockCircleOutlined,
  DeleteOutlined,
  PlusOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import { useRouter } from "next/navigation";
import type { UserProfile } from "@/core/contracts/auth";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import { color } from "@/core/theme/tokens";
import {
  validateCitizenshipNumberValue,
  validateEmailValue,
  validateMobileValue,
  validatePanNumberValue,
} from "@/features/auth/utils/validation";
import FileUploadField from "@/features/shared/components/FileUploadField";
import { usePortalGates } from "@/features/shared/components/PortalGateContext";
import { bffFetch, bffProxy } from "@/features/shared/utils/bffClient";
import { serializeUploadFiles } from "./serializeUploadFiles";
import { useAdministrativeDivisions } from "./useAdministrativeDivisions";

interface ContactPersonItem {
  name: string;
  contactNumber: string;
  designation: string;
  email: string;
}

interface PaymentMethodEntry {
  paymentMethod: "ESEWA" | "KHALTI" | "CONNECT_IPS" | "NEPAL_PAY" | "BANK";
  accountId: string;
  accountName: string;
  bankName?: string;
}

interface VehicleOwnerWizardValues {
  vehicleOwnerCategory: "INDIVIDUAL" | "COMPANY";
  companyName?: string;
  designation?: string;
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
}

export function VehicleOwnerOnboardingView() {
  const router = useRouter();
  const storeProfile = useAppStore((s) => s.userProfile);
  const setStoreProfile = useAppStore((s) => s.setUserProfile);
  const resetSessionState = useAppStore((s) => s.resetSessionState);
  const { registerGateSlot } = usePortalGates();

  const [form] = Form.useForm<VehicleOwnerWizardValues>();
  const [step, setStep] = useState(0);
  const [categoryOverride, setCategoryOverride] = useState<
    "INDIVIDUAL" | "COMPANY" | null
  >(null);
  const category: "INDIVIDUAL" | "COMPANY" =
    categoryOverride ??
    (storeProfile?.user.company?.companyName ? "COMPANY" : "INDIVIDUAL");
  const [submitting, setSubmitting] = useState(false);
  const [successOpen, setSuccessOpen] = useState(false);

  // Contact persons (for COMPANY)
  const [contactPersons, setContactPersons] = useState<ContactPersonItem[]>([]);
  const [cpDraft, setCpDraft] = useState<ContactPersonItem>({
    name: "",
    contactNumber: "",
    designation: "",
    email: "",
  });

  // Payment methods (for Payment Details tab)
  const [paymentEntries, setPaymentEntries] = useState<PaymentMethodEntry[]>([]);
  const [selectedPayOption, setSelectedPayOption] = useState<
    PaymentMethodEntry["paymentMethod"] | undefined
  >(undefined);
  const [payDraft, setPayDraft] = useState({
    accountName: "",
    accountId: "",
    bankName: "",
  });

  // Controlled Document FileUploadField states (media/upload/v2)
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
    loading: divisionsLoading,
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
    });
  }, [storeProfile, form]);

  const user = storeProfile?.user;
  const isUnapproved = Boolean(user && !user.isApproved);

  const handleLogout = async () => {
    await bffFetch("auth/logout", { method: "POST" });
    resetSessionState();
    router.replace("/login");
  };

  const getFieldsForStep = (
    targetStep: number
  ): Array<keyof VehicleOwnerWizardValues> => {
    if (targetStep === 0) {
      return category === "COMPANY"
        ? [
            "vehicleOwnerCategory",
            "companyName",
            "registrationNumber",
            "firstName",
            "middleName",
            "lastName",
            "email",
            "contactNumber",
            "designation",
            "panNumber",
            "citizenshipNumber",
          ]
        : [
            "vehicleOwnerCategory",
            "firstName",
            "middleName",
            "lastName",
            "email",
            "contactNumber",
            "designation",
            "panNumber",
            "citizenshipNumber",
          ];
    }
    if (targetStep === 1) {
      return ["provinceId", "districtId", "municipalityId", "streetAddress"];
    }
    if (targetStep === 2) {
      return ["licenseNumber", "licenseExpiryDate"];
    }
    return [];
  };

  const handleNextStep = async () => {
    const fieldsToValidate = getFieldsForStep(step);
    try {
      if (fieldsToValidate.length > 0) {
        await form.validateFields(fieldsToValidate);
      }
      setStep((s) => Math.min(3, s + 1));
    } catch {
      message.warning("Please fill in all required fields before proceeding.");
    }
  };

  const handleFinishFailed = (errorInfo: {
    errorFields: Array<{ name: (string | number)[] }>;
  }) => {
    const firstField = errorInfo.errorFields[0]?.name?.[0];
    if (firstField) {
      const step0Fields = new Set<string>(getFieldsForStep(0));
      const step1Fields = new Set<string>(getFieldsForStep(1));
      const step2Fields = new Set<string>(getFieldsForStep(2));
      if (step0Fields.has(String(firstField))) {
        setStep(0);
      } else if (step1Fields.has(String(firstField))) {
        setStep(1);
      } else if (step2Fields.has(String(firstField))) {
        setStep(2);
      }
    }
    message.warning("Please fill in all required fields before saving.");
  };

  const handleAddContactPerson = () => {
    if (
      !cpDraft.name.trim() ||
      !cpDraft.contactNumber.trim() ||
      !cpDraft.designation.trim() ||
      !cpDraft.email.trim()
    ) {
      message.warning("Please complete all contact person fields.");
      return;
    }
    const phoneErr = validateMobileValue(cpDraft.contactNumber);
    if (phoneErr) {
      message.error(phoneErr);
      return;
    }
    const emailErr = validateEmailValue(cpDraft.email, true);
    if (emailErr) {
      message.error(emailErr);
      return;
    }
    if (
      contactPersons.some(
        (c) =>
          c.contactNumber === cpDraft.contactNumber.trim() ||
          c.email === cpDraft.email.trim()
      )
    ) {
      message.error("Contact number or email already exists in the list.");
      return;
    }
    setContactPersons((prev) => [
      ...prev,
      {
        name: cpDraft.name.trim(),
        contactNumber: cpDraft.contactNumber.trim(),
        designation: cpDraft.designation.trim(),
        email: cpDraft.email.trim(),
      },
    ]);
    setCpDraft({ name: "", contactNumber: "", designation: "", email: "" });
  };

  const handleAddPaymentMethod = () => {
    if (!selectedPayOption) {
      message.warning("Select a payment method first.");
      return;
    }
    if (!payDraft.accountName.trim() || !payDraft.accountId.trim()) {
      message.warning("Please enter account holder name and ID/number.");
      return;
    }
    if (selectedPayOption === "BANK" && !payDraft.bankName.trim()) {
      message.warning("Please enter bank name.");
      return;
    }
    if (
      (selectedPayOption === "ESEWA" || selectedPayOption === "KHALTI") &&
      validateMobileValue(payDraft.accountId)
    ) {
      message.error("Enter a valid 10-digit Nepal mobile number for wallet ID.");
      return;
    }
    setPaymentEntries((prev) => [
      ...prev,
      {
        paymentMethod: selectedPayOption,
        accountName: payDraft.accountName.trim(),
        accountId: payDraft.accountId.trim(),
        ...(selectedPayOption === "BANK" ? { bankName: payDraft.bankName.trim() } : {}),
      },
    ]);
    setSelectedPayOption(undefined);
    setPayDraft({ accountName: "", accountId: "", bankName: "" });
  };

  const handleSkip = async () => {
    setSubmitting(true);
    try {
      const res = await bffProxy<UserProfile | { skipped?: boolean }>(
        "users/skip-additional-info"
      );
      if (!res.success) {
        message.error(res.error?.message || "Unable to skip additional information.");
        return;
      }
      if (storeProfile) {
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
      designation: vals.designation?.trim() || undefined,
      email: vals.email?.trim() || storeProfile?.user.email,
      contactNumber: vals.contactNumber?.trim() || storeProfile?.user.contactNumber,
      panNumber: vals.panNumber?.trim(),
      citizenshipNumber: vals.citizenshipNumber?.trim(),
      licenseNumber: vals.licenseNumber?.trim(),
      licenseExpiryDate: formattedExpiry,
      registrationNumber: vals.registrationNumber?.trim(),
      paymentMethod: paymentEntries,
      paymentMethods: paymentEntries.map((p) => p.paymentMethod),
      contactPerson: category === "COMPANY" ? contactPersons : undefined,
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
              designation: vals.designation?.trim(),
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

      message.success("Vehicle owner additional information saved.");
      setSuccessOpen(true);
    } finally {
      setSubmitting(false);
    }
  };

  const tabItems = [
    {
      key: "0",
      label: category === "COMPANY" ? "Company Details" : "Personal Details",
    },
    { key: "1", label: "Address Information" },
    { key: "2", label: "Documents" },
    { key: "3", label: "Payment Details" },
  ];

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

      <Card
        style={{
          borderRadius: 12,
          borderColor: color.BORDER_GREY,
          boxShadow: "0 1px 3px rgba(16, 24, 40, 0.05)",
        }}
      >
        <Steps
          current={step}
          onChange={(next) => setStep(next)}
          style={{ marginBottom: 16 }}
          items={tabItems.map((t) => ({ title: t.label }))}
        />

        <Tabs
          activeKey={String(step)}
          onChange={(k) => setStep(Number(k))}
          items={tabItems}
          style={{ marginBottom: 12 }}
        />

        <Form
          form={form}
          layout="vertical"
          onFinish={() => void handleFinish()}
          onFinishFailed={handleFinishFailed}
          requiredMark={false}
        >
          <div style={{ display: step === 0 ? "block" : "none" }}>
            <Card
              size="small"
              title={category === "COMPANY" ? "Company & Owner Details" : "Personal Details"}
              style={{ borderRadius: 10, backgroundColor: "#FCFCFD" }}
            >
              <Form.Item
                name="vehicleOwnerCategory"
                label="Category"
                rules={[{ required: true }]}
              >
                <Select
                  size="large"
                  onChange={(v: "INDIVIDUAL" | "COMPANY") => setCategoryOverride(v)}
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
                    rules={[{ required: true, message: "First name is required" }]}
                  >
                    <Input size="large" />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={8}>
                  <Form.Item name="middleName" label="Middle Name">
                    <Input size="large" placeholder="Optional" />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={8}>
                  <Form.Item
                    name="lastName"
                    label="Last Name"
                    rules={[{ required: true, message: "Last name is required" }]}
                  >
                    <Input size="large" />
                  </Form.Item>
                </Col>
              </Row>

              <Row gutter={16}>
                <Col xs={24} sm={12}>
                  <Form.Item
                    name="email"
                    label="Email"
                    rules={[
                      {
                        validator: async (_, v: string) => {
                          const err = validateEmailValue(v, false);
                          if (err) throw new Error(err);
                        },
                      },
                    ]}
                  >
                    <Input size="large" placeholder="name@example.com" />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12}>
                  <Form.Item name="contactNumber" label="Phone Number">
                    <Input size="large" disabled />
                  </Form.Item>
                </Col>
              </Row>

              <Row gutter={16}>
                <Col xs={24} sm={8}>
                  <Form.Item name="designation" label="Designation">
                    <Input size="large" placeholder="Optional" />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={8}>
                  <Form.Item
                    name="panNumber"
                    label="PAN / VAT Number"
                    rules={[
                      {
                        validator: async (_, v: string) => {
                          const err = validatePanNumberValue(v);
                          if (err) throw new Error(err);
                        },
                      },
                    ]}
                  >
                    <Input size="large" placeholder="9-digit PAN/VAT" maxLength={9} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={8}>
                  <Form.Item
                    name="citizenshipNumber"
                    label="Citizenship Number"
                    rules={[
                      {
                        validator: async (_, v: string) => {
                          const err = validateCitizenshipNumberValue(v);
                          if (err) throw new Error(err);
                        },
                      },
                    ]}
                  >
                    <Input size="large" placeholder="e.g., 27-01-75-01923" />
                  </Form.Item>
                </Col>
              </Row>
            </Card>
          </div>

          <div style={{ display: step === 1 ? "block" : "none" }}>
            <Card
              size="small"
              title="Address Information (Nepal Administrative Divisions)"
              style={{ borderRadius: 10, backgroundColor: "#FCFCFD" }}
            >
              <Row gutter={16}>
                <Col xs={24} sm={8}>
                  <Form.Item
                    name="provinceId"
                    label="State / Province"
                    rules={[{ required: true, message: "Select a province" }]}
                  >
                    <Select
                      size="large"
                      loading={divisionsLoading}
                      showSearch
                      optionFilterProp="label"
                      placeholder="Select province"
                      options={provinces.map((p, idx) => ({
                        value: p.id,
                        label: `Province ${idx + 1} - ${p.name}`,
                      }))}
                      onChange={(val: number) => {
                        setProvinceId(val);
                        setDistrictId(undefined);
                        form.setFieldsValue({
                          districtId: undefined,
                          municipalityId: undefined,
                        });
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
                      loading={divisionsLoading}
                      showSearch
                      optionFilterProp="label"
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
                      loading={divisionsLoading}
                      showSearch
                      optionFilterProp="label"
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
            </Card>
          </div>

          <div style={{ display: step === 2 ? "block" : "none" }}>
            <Card
              size="small"
              title="License & KYC Documents"
              style={{ marginBottom: 16, borderRadius: 10, backgroundColor: "#FCFCFD" }}
            >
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
                      uploadEndpoint="/api/bff/proxy/media/upload/v2"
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
                      uploadEndpoint="/api/bff/proxy/media/upload/v2"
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
                          uploadEndpoint="/api/bff/proxy/media/upload/v2"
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
                          uploadEndpoint="/api/bff/proxy/media/upload/v2"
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
                          uploadEndpoint="/api/bff/proxy/media/upload/v2"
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
                          uploadEndpoint="/api/bff/proxy/media/upload/v2"
                          value={logoFiles}
                          onChange={setLogoFiles}
                        />
                      </Card>
                    </Col>
                  </>
                )}
              </Row>
            </Card>

            {category === "COMPANY" && (
              <Card
                size="small"
                title="Company Contact Persons"
                style={{ borderRadius: 10, backgroundColor: "#FCFCFD" }}
              >
                <Row gutter={12}>
                  <Col xs={24} sm={6}>
                    <Input
                      placeholder="Contact Name"
                      value={cpDraft.name}
                      onChange={(e) => setCpDraft((d) => ({ ...d, name: e.target.value }))}
                    />
                  </Col>
                  <Col xs={24} sm={6}>
                    <Input
                      placeholder="Contact Number (98...)"
                      value={cpDraft.contactNumber}
                      onChange={(e) =>
                        setCpDraft((d) => ({ ...d, contactNumber: e.target.value }))
                      }
                    />
                  </Col>
                  <Col xs={24} sm={5}>
                    <Input
                      placeholder="Designation"
                      value={cpDraft.designation}
                      onChange={(e) =>
                        setCpDraft((d) => ({ ...d, designation: e.target.value }))
                      }
                    />
                  </Col>
                  <Col xs={24} sm={5}>
                    <Input
                      placeholder="Email"
                      value={cpDraft.email}
                      onChange={(e) => setCpDraft((d) => ({ ...d, email: e.target.value }))}
                    />
                  </Col>
                  <Col xs={24} sm={2}>
                    <Button
                      icon={<PlusOutlined />}
                      onClick={handleAddContactPerson}
                      block
                    >
                      Add
                    </Button>
                  </Col>
                </Row>

                {contactPersons.length > 0 && (
                  <Table
                    style={{ marginTop: 12 }}
                    size="small"
                    pagination={false}
                    dataSource={contactPersons}
                    rowKey="contactNumber"
                    columns={[
                      { title: "Contact Name", dataIndex: "name" },
                      { title: "Contact Number", dataIndex: "contactNumber" },
                      { title: "Designation", dataIndex: "designation" },
                      { title: "Email", dataIndex: "email" },
                      {
                        title: "Action",
                        render: (_, rec) => (
                          <Button
                            type="link"
                            danger
                            size="small"
                            onClick={() =>
                              setContactPersons((prev) =>
                                prev.filter((c) => c.contactNumber !== rec.contactNumber)
                              )
                            }
                          >
                            Delete
                          </Button>
                        ),
                      },
                    ]}
                  />
                )}
              </Card>
            )}
          </div>

          <div style={{ display: step === 3 ? "block" : "none" }}>
            <Card
              size="small"
              title="Payment Details & Settlement Accounts"
              style={{ borderRadius: 10, backgroundColor: "#FCFCFD" }}
            >
              <Row gutter={12} align="bottom">
                <Col xs={24} sm={10}>
                  <Form.Item label="Payment Method" style={{ marginBottom: 12 }}>
                    <Select
                      size="large"
                      placeholder="Select a payment method"
                      value={selectedPayOption}
                      onChange={(val) => setSelectedPayOption(val)}
                      options={[
                        { value: "ESEWA", label: "eSewa" },
                        { value: "KHALTI", label: "Khalti" },
                        { value: "CONNECT_IPS", label: "ConnectIPS" },
                        { value: "NEPAL_PAY", label: "NepalPay" },
                        { value: "BANK", label: "Bank Transfer" },
                      ]}
                    />
                  </Form.Item>
                </Col>
              </Row>

              {selectedPayOption && (
                <Row gutter={12} style={{ marginBottom: 16 }}>
                  <Col xs={24} sm={selectedPayOption === "BANK" ? 7 : 10}>
                    <Input
                      size="large"
                      placeholder={
                        selectedPayOption === "BANK" ? "Account Name" : "Full Name"
                      }
                      value={payDraft.accountName}
                      onChange={(e) =>
                        setPayDraft((d) => ({ ...d, accountName: e.target.value }))
                      }
                    />
                  </Col>
                  {selectedPayOption === "BANK" && (
                    <Col xs={24} sm={7}>
                      <Input
                        size="large"
                        placeholder="Bank Name"
                        value={payDraft.bankName}
                        onChange={(e) =>
                          setPayDraft((d) => ({ ...d, bankName: e.target.value }))
                        }
                      />
                    </Col>
                  )}
                  <Col xs={24} sm={selectedPayOption === "BANK" ? 6 : 10}>
                    <Input
                      size="large"
                      placeholder={
                        selectedPayOption === "BANK"
                          ? "Account Number"
                          : "Wallet Mobile / Account ID"
                      }
                      value={payDraft.accountId}
                      onChange={(e) =>
                        setPayDraft((d) => ({ ...d, accountId: e.target.value }))
                      }
                    />
                  </Col>
                  <Col xs={24} sm={4}>
                    <Button
                      size="large"
                      icon={<PlusOutlined />}
                      onClick={handleAddPaymentMethod}
                      block
                    >
                      Add
                    </Button>
                  </Col>
                </Row>
              )}

              {paymentEntries.length > 0 ? (
                <List
                  bordered
                  dataSource={paymentEntries}
                  renderItem={(item, idx) => (
                    <List.Item
                      actions={[
                        <Button
                          key="del"
                          type="text"
                          danger
                          icon={<DeleteOutlined />}
                          onClick={() =>
                            setPaymentEntries((prev) => prev.filter((_, i) => i !== idx))
                          }
                        />,
                      ]}
                    >
                      <Space wrap>
                        <Tag color="orange">{item.paymentMethod}</Tag>
                        <Typography.Text strong>{item.accountName}</Typography.Text>
                        <Typography.Text type="secondary">
                          {item.bankName ? `${item.bankName} · ` : ""}
                          {item.accountId}
                        </Typography.Text>
                      </Space>
                    </List.Item>
                  )}
                />
              ) : (
                <Typography.Text type="secondary">
                  No settlement accounts added yet. Select a payment method above to add one.
                </Typography.Text>
              )}
            </Card>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              marginTop: 24,
              paddingTop: 16,
              borderTop: `1px solid ${color.BORDER_GREY}`,
            }}
          >
            <Button disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>
              Previous
            </Button>
            <Space>
              {step < 3 ? (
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
