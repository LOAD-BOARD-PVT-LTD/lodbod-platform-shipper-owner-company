"use client";

import React, { useEffect, useState } from "react";
import {
  Button,
  Card,
  Checkbox,
  Col,
  Divider,
  Form,
  Input,
  Modal,
  Row,
  Select,
  Space,
  Steps,
  Tabs,
  Typography,
} from "antd";
import type { UploadFile } from "antd/es/upload/interface";
import {
  CheckCircleFilled,
  ClockCircleOutlined,
  DeleteOutlined,
  PlusOutlined,
} from "@ant-design/icons";
import { useRouter } from "next/navigation";
import type { UserProfile } from "@/core/contracts/auth";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import { color } from "@/core/theme/tokens";
import {
  validateAlternativeContactValue,
  validatePanNumberValue,
} from "@/features/auth/utils/validation";
import FileUploadField from "@/features/shared/components/FileUploadField";
import { usePortalGates } from "@/features/shared/components/PortalGateContext";
import { bffFetch, bffProxy } from "@/features/shared/utils/bffClient";
import { serializeUploadFiles } from "./serializeUploadFiles";
import { useAdministrativeDivisions } from "./useAdministrativeDivisions";

const BUSINESS_TYPES = [
  { value: "manufacturer", label: "Manufacturer" },
  { value: "distributor", label: "Distributor" },
  { value: "retailer", label: "Retailer" },
  { value: "others", label: "Others" },
];

const GOODS_TYPES = [
  "Machinery or machinery parts",
  "Furniture & wood product",
  "Food & beverages",
  "Textile & apparel or leather products",
  "Car spare parts",
  "Medical devices & supply",
  "Sanitary products",
  "Construction Materials",
  "Electronics or electronics spare parts",
  "Chemicals / Liquids / Oils",
  "Industrial Equipments",
  "Perishable Goods",
  "Vehicles",
  "Biscuits",
  "Snacks",
  "Noodles",
  "Others",
].map((g) => ({ value: g, label: g }));

const SHIPPING_FREQUENCIES = [
  { value: "DAILY", label: "Daily" },
  { value: "WEEKLY", label: "Weekly" },
  { value: "FORTNIGHTLY", label: "Fortnightly" },
  { value: "MONTHLY", label: "Monthly" },
  { value: "NOTDEFINED", label: "Frequency not defined" },
];

interface ShipperWizardValues {
  accountCategory: "INDIVIDUAL" | "COMPANY";
  companyName?: string;
  panNumber?: string;
  registrationNumber?: string;
  businessType?: string;
  shippingFrequency?: string;
  goodTypes?: string[];
  firstName: string;
  middleName?: string;
  lastName: string;
  designation?: string;
  provinceId?: number;
  districtId?: number;
  municipalityId?: number;
  streetAddress: string;
  pickupName?: string;
  pickupCategory?: string;
  pickupStreetAddress?: string;
  deliveryName?: string;
  deliveryCategory?: string;
  deliveryStreetAddress?: string;
}

export function ShipperOnboardingView() {
  const router = useRouter();
  const storeProfile = useAppStore((s) => s.userProfile);
  const setStoreProfile = useAppStore((s) => s.setUserProfile);
  const resetSessionState = useAppStore((s) => s.resetSessionState);
  const { registerGateSlot } = usePortalGates();

  const [form] = Form.useForm<ShipperWizardValues>();
  const [step, setStep] = useState(0);
  const [categoryOverride, setCategoryOverride] = useState<
    "INDIVIDUAL" | "COMPANY" | null
  >(null);
  const category: "INDIVIDUAL" | "COMPANY" =
    categoryOverride ??
    (storeProfile?.user.company?.companyName ? "COMPANY" : "INDIVIDUAL");
  const [submitting, setSubmitting] = useState(false);
  const [successOpen, setSuccessOpen] = useState(false);
  const [alternativeContacts, setAlternativeContacts] = useState<string[]>([""]);
  const [isSetupCheck, setIsSetupCheck] = useState(false);

  // Controlled Document FileUploadField states (media/upload/v2)
  const [panFiles, setPanFiles] = useState<UploadFile[]>([]);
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

  const getFieldsForStep = (
    targetStep: number
  ): Array<keyof ShipperWizardValues> => {
    if (targetStep === 0) {
      return category === "COMPANY"
        ? [
            "accountCategory",
            "companyName",
            "designation",
            "panNumber",
            "registrationNumber",
            "firstName",
            "middleName",
            "lastName",
            "businessType",
            "shippingFrequency",
            "goodTypes",
          ]
        : [
            "accountCategory",
            "firstName",
            "middleName",
            "lastName",
            "panNumber",
            "shippingFrequency",
          ];
    }
    if (targetStep === 1) {
      return ["provinceId", "districtId", "municipalityId", "streetAddress"];
    }
    return [];
  };

  const handleNextStep = async () => {
    if (step === 0 && category === "INDIVIDUAL") {
      for (const contact of alternativeContacts) {
        const err = validateAlternativeContactValue(contact);
        if (err) {
          message.error(`Alternative Contact: ${err}`);
          return;
        }
      }
    }

    const fieldsToValidate = getFieldsForStep(step);
    try {
      if (fieldsToValidate.length > 0) {
        await form.validateFields(fieldsToValidate);
      }
      setStep((s) => Math.min(2, s + 1));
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
      if (step0Fields.has(String(firstField))) {
        setStep(0);
      } else if (step1Fields.has(String(firstField))) {
        setStep(1);
      }
    }
    message.warning("Please fill in all required fields before saving.");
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
    for (const contact of alternativeContacts) {
      const err = validateAlternativeContactValue(contact);
      if (err) {
        message.error(`Alternative Contact: ${err}`);
        setStep(0);
        return;
      }
    }

    const vals = form.getFieldsValue(true) as ShipperWizardValues;
    const userId = storeProfile?.user.userId ?? 0;
    const selectedProvince = provinces.find((p) => p.id === vals.provinceId);
    const selectedDistrict = districts.find((d) => d.id === vals.districtId);
    const selectedMunicipality = municipalities.find(
      (m) => m.id === vals.municipalityId
    );

    const cleanAlternativeContacts = alternativeContacts
      .map((c) => c.trim())
      .filter(Boolean);

    const payload = {
      shipperCategory: category,
      firstName: vals.firstName?.trim(),
      middleName: vals.middleName?.trim() || null,
      lastName: vals.lastName?.trim(),
      designation: vals.designation?.trim() || undefined,
      businessType: vals.businessType,
      shippingFrequency: vals.shippingFrequency,
      goodTypes: vals.goodTypes ?? [],
      panNumber: vals.panNumber?.trim(),
      registrationNumber: vals.registrationNumber?.trim(),
      alternativeContacts: cleanAlternativeContacts,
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
      ...(isSetupCheck
        ? {
            setup: {
              pickupLocationName: vals.pickupName?.trim(),
              pickupLocationCategory: vals.pickupCategory,
              pickupStreetAddress: vals.pickupStreetAddress?.trim(),
              dropLocationName: vals.deliveryName?.trim(),
              dropLocationCategory: vals.deliveryCategory,
              dropStreetAddress: vals.deliveryStreetAddress?.trim(),
            },
          }
        : {}),
      ...(category === "COMPANY"
        ? {
            company: {
              ...(storeProfile?.user.company ?? {}),
              companyName: vals.companyName?.trim(),
              panNumber: vals.panNumber?.trim(),
              registrationNumber: vals.registrationNumber?.trim(),
              businessType: vals.businessType,
              shippingFrequency: vals.shippingFrequency,
              goodTypes: vals.goodTypes ?? [],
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

      message.success("Shipper additional information saved.");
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
              title={category === "COMPANY" ? "Company & Account Details" : "Personal Details"}
              style={{ marginBottom: 16, borderRadius: 10, backgroundColor: "#FCFCFD" }}
            >
              <Form.Item
                name="accountCategory"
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
                    <Form.Item name="designation" label="Designation">
                      <Input size="large" placeholder="e.g., Supply Chain Manager" />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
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

              {category === "COMPANY" ? (
                <Row gutter={16}>
                  <Col xs={24} sm={12}>
                    <Form.Item name="businessType" label="Business Type">
                      <Select
                        size="large"
                        placeholder="Select business type"
                        options={BUSINESS_TYPES}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Form.Item name="shippingFrequency" label="How Often Do You Ship?">
                      <Select size="large" options={SHIPPING_FREQUENCIES} />
                    </Form.Item>
                  </Col>
                  <Col span={24}>
                    <Form.Item name="goodTypes" label="Types of Goods">
                      <Select
                        mode="multiple"
                        size="large"
                        placeholder="Select types of goods"
                        options={GOODS_TYPES}
                      />
                    </Form.Item>
                  </Col>
                </Row>
              ) : (
                <Row gutter={16}>
                  <Col xs={24} sm={12}>
                    <Form.Item
                      name="panNumber"
                      label="PAN Number"
                      rules={[
                        {
                          validator: async (_, v: string) => {
                            const err = validatePanNumberValue(v);
                            if (err) throw new Error(err);
                          },
                        },
                      ]}
                    >
                      <Input size="large" placeholder="9-digit PAN" maxLength={9} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Form.Item name="shippingFrequency" label="Shipping Frequency">
                      <Select size="large" options={SHIPPING_FREQUENCIES} />
                    </Form.Item>
                  </Col>
                </Row>
              )}
            </Card>

            {category === "INDIVIDUAL" && (
              <Card
                size="small"
                title="Alternative Contact Numbers"
                style={{ borderRadius: 10, backgroundColor: "#FCFCFD" }}
                extra={
                  <Button
                    type="dashed"
                    size="small"
                    icon={<PlusOutlined />}
                    onClick={() => setAlternativeContacts((prev) => [...prev, ""])}
                  >
                    Add Number
                  </Button>
                }
              >
                <Space direction="vertical" style={{ width: "100%" }} size={8}>
                  {alternativeContacts.map((val, idx) => (
                    <Space key={idx} style={{ width: "100%" }} align="center">
                      <Input
                        size="large"
                        placeholder="98XXXXXXXX or 01XXXXXXX"
                        value={val}
                        onChange={(e) => {
                          const next = [...alternativeContacts];
                          next[idx] = e.target.value;
                          setAlternativeContacts(next);
                        }}
                        style={{ width: 280 }}
                      />
                      {alternativeContacts.length > 1 && (
                        <Button
                          type="text"
                          danger
                          icon={<DeleteOutlined />}
                          onClick={() =>
                            setAlternativeContacts((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                        />
                      )}
                    </Space>
                  ))}
                </Space>
              </Card>
            )}
          </div>

          <div style={{ display: step === 1 ? "block" : "none" }}>
            <Card
              size="small"
              title="Primary Address (Nepal Administrative Divisions)"
              style={{ marginBottom: 16, borderRadius: 10, backgroundColor: "#FCFCFD" }}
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
                    <Input size="large" placeholder="e.g., Kalanki Chowk, Ward 14" />
                  </Form.Item>
                </Col>
              </Row>
            </Card>

            <Card
              size="small"
              style={{ borderRadius: 10, backgroundColor: "#FCFCFD" }}
            >
              <Checkbox
                checked={isSetupCheck}
                onChange={(e) => setIsSetupCheck(e.target.checked)}
              >
                <span style={{ fontWeight: 600 }}>
                  Set up default Pickup &amp; Delivery locations
                </span>
              </Checkbox>
              {isSetupCheck && (
                <>
                  <Divider style={{ margin: "14px 0" }} />
                  <Row gutter={16}>
                    <Col xs={24} md={12}>
                      <Typography.Text strong style={{ display: "block", marginBottom: 8 }}>
                        Default Pickup Address
                      </Typography.Text>
                      <Form.Item name="pickupName" label="Location Name">
                        <Input size="large" placeholder="e.g., Main Factory" />
                      </Form.Item>
                      <Form.Item name="pickupCategory" label="Category">
                        <Select
                          size="large"
                          placeholder="Select category"
                          options={[
                            { value: "factory", label: "Factory" },
                            { value: "warehouse", label: "Warehouse" },
                            { value: "other", label: "Other" },
                          ]}
                        />
                      </Form.Item>
                      <Form.Item name="pickupStreetAddress" label="Street Address">
                        <Input size="large" placeholder="Pickup street address" />
                      </Form.Item>
                    </Col>
                    <Col xs={24} md={12}>
                      <Typography.Text strong style={{ display: "block", marginBottom: 8 }}>
                        Default Delivery Address
                      </Typography.Text>
                      <Form.Item name="deliveryName" label="Location Name">
                        <Input size="large" placeholder="e.g., Central Warehouse" />
                      </Form.Item>
                      <Form.Item name="deliveryCategory" label="Category">
                        <Select
                          size="large"
                          placeholder="Select category"
                          options={[
                            { value: "consignee", label: "Consignee" },
                            { value: "warehouse", label: "Warehouse" },
                            { value: "other", label: "Other" },
                          ]}
                        />
                      </Form.Item>
                      <Form.Item name="deliveryStreetAddress" label="Street Address">
                        <Input size="large" placeholder="Delivery street address" />
                      </Form.Item>
                    </Col>
                  </Row>
                </>
              )}
            </Card>
          </div>

          <div style={{ display: step === 2 ? "block" : "none" }}>
            <Row gutter={[16, 16]}>
              <Col xs={24} sm={12}>
                <Card
                  size="small"
                  title={category === "COMPANY" ? "PAN / VAT Document" : "PAN Document"}
                  style={{ borderRadius: 10, backgroundColor: "#FCFCFD" }}
                >
                  <FileUploadField
                    label="Upload PAN/VAT"
                    maxFiles={1}
                    uploadEndpoint="/api/bff/proxy/media/upload/v2"
                    value={panFiles}
                    onChange={setPanFiles}
                  />
                </Card>
              </Col>
              {category === "COMPANY" && (
                <>
                  <Col xs={24} sm={12}>
                    <Card
                      size="small"
                      title="Company Registration Certificate"
                      style={{ borderRadius: 10, backgroundColor: "#FCFCFD" }}
                    >
                      <FileUploadField
                        label="Upload Registration Doc"
                        maxFiles={1}
                        uploadEndpoint="/api/bff/proxy/media/upload/v2"
                        value={registrationFiles}
                        onChange={setRegistrationFiles}
                      />
                    </Card>
                  </Col>
                  <Col xs={24} sm={12}>
                    <Card
                      size="small"
                      title="Company Logo"
                      style={{ borderRadius: 10, backgroundColor: "#FCFCFD" }}
                    >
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
