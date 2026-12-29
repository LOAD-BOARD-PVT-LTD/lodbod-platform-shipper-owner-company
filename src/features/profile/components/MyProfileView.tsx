"use client";

import React, { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Col,
  DatePicker,
  Form,
  Input,
  List,
  Row,
  Select,
  Space,
  Spin,
  Tabs,
  Tag,
  Typography,
} from "antd";
import type { UploadFile } from "antd/es/upload/interface";
import {
  BankOutlined,
  DeleteOutlined,
  EnvironmentOutlined,
  FileTextOutlined,
  LockOutlined,
  PlusOutlined,
  SaveOutlined,
  UserOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import Link from "next/link";
import { getPrimaryRoleCode } from "@/core/auth/rbac";
import type { UserProfile } from "@/core/contracts/auth";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import { color } from "@/core/theme/tokens";
import {
  validateMobileValue,
  validatePanNumberValue,
  validatePasswordStrength,
} from "@/features/auth/utils/validation";
import FileUploadField from "@/features/shared/components/FileUploadField";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { serializeUploadFiles } from "./serializeUploadFiles";
import { useAdministrativeDivisions } from "./useAdministrativeDivisions";

interface ProfileFormValues {
  firstName: string;
  middleName?: string;
  lastName: string;
  designation?: string;
  companyName?: string;
  panNumber?: string;
  registrationNumber?: string;
  businessType?: string;
  shippingFrequency?: string;
  licenseNumber?: string;
  licenseExpiryDate?: dayjs.Dayjs | string | null;
  provinceId?: number;
  districtId?: number;
  municipalityId?: number;
  streetAddress?: string;
}

interface PasswordFormValues {
  oldPassword: string;
  newPassword: string;
  confirmPassword: string;
}

interface PaymentEntry {
  paymentMethod: "ESEWA" | "KHALTI" | "CONNECT_IPS" | "NEPAL_PAY" | "BANK";
  accountName: string;
  accountId: string;
  bankName?: string;
}

export function MyProfileView() {
  const storeProfile = useAppStore((s) => s.userProfile);
  const setStoreProfile = useAppStore((s) => s.setUserProfile);

  const [profileForm] = Form.useForm<ProfileFormValues>();
  const [passwordForm] = Form.useForm<PasswordFormValues>();

  const [loading, setLoading] = useState(!storeProfile);
  const [activeTab, setActiveTab] = useState("personal");
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Documents (media/upload/v2)
  const [panFiles, setPanFiles] = useState<UploadFile[]>([]);
  const [registrationFiles, setRegistrationFiles] = useState<UploadFile[]>([]);
  const [logoFiles, setLogoFiles] = useState<UploadFile[]>([]);
  const [licenseFiles, setLicenseFiles] = useState<UploadFile[]>([]);
  const [citizenshipFrontFiles, setCitizenshipFrontFiles] = useState<UploadFile[]>([]);
  const [citizenshipBackFiles, setCitizenshipBackFiles] = useState<UploadFile[]>([]);

  // Payment methods (for Vehicle Owner)
  const [paymentEntries, setPaymentEntries] = useState<PaymentEntry[]>([]);
  const [selectedPayOption, setSelectedPayOption] = useState<
    PaymentEntry["paymentMethod"] | undefined
  >(undefined);
  const [payDraft, setPayDraft] = useState({
    accountName: "",
    accountId: "",
    bankName: "",
  });
  const [preferredMethods, setPreferredMethods] = useState<string[]>(["CONNECT_IPS"]);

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
    if (storeProfile) {
      const u = storeProfile.user;
      const addr = storeProfile.userAddress;
      profileForm.setFieldsValue({
        firstName: u.firstName,
        middleName: u.middleName ?? "",
        lastName: u.lastName,
        companyName: u.company?.companyName ?? "",
        panNumber: u.company?.panNumber ?? "",
        registrationNumber: u.company?.registrationNumber ?? "",
        provinceId: addr?.provinceId,
        districtId: addr?.districtId,
        municipalityId: addr?.municipalityId,
        streetAddress: addr?.streetAddress ?? u.address ?? "",
      });
      return;
    }

    let active = true;
    void (async () => {
      try {
        const res = await bffProxy<UserProfile>("auth/profile");
        if (active && res.success && res.data) {
          setStoreProfile(res.data);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [storeProfile, setStoreProfile, profileForm]);

  const roleCode = getPrimaryRoleCode(storeProfile);
  const isShipper = roleCode === "SHIPPER";
  const isVehicleOwner = roleCode === "VEHICLE_OWNER";
  const isCompany = Boolean(storeProfile?.user.company?.companyName);

  const handleAddPaymentEntry = () => {
    if (!selectedPayOption) {
      message.warning("Please select a payment method.");
      return;
    }
    if (!payDraft.accountName.trim() || !payDraft.accountId.trim()) {
      message.warning("Please provide account name and ID/number.");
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
      message.error("Enter a valid 10-digit Nepal mobile number.");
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

  const handleSaveProfile = async (values: ProfileFormValues) => {
    setSavingProfile(true);
    try {
      const selectedProvince = provinces.find((p) => p.id === values.provinceId);
      const selectedDistrict = districts.find((d) => d.id === values.districtId);
      const selectedMunicipality = municipalities.find(
        (m) => m.id === values.municipalityId
      );
      const userId = storeProfile?.user.userId ?? 0;

      const userAddressPayload = {
        provinceId: values.provinceId,
        provinceName: selectedProvince?.name,
        districtId: values.districtId,
        districtName: selectedDistrict?.name,
        municipalityId: values.municipalityId,
        municipalityName: selectedMunicipality?.name,
        streetAddress: values.streetAddress?.trim() || "",
      };

      const companyPayload = values.companyName?.trim()
        ? {
            ...(storeProfile?.user.company ?? {}),
            companyName: values.companyName.trim(),
            panNumber: values.panNumber?.trim(),
            registrationNumber: values.registrationNumber?.trim(),
            address: values.streetAddress?.trim() || storeProfile?.user.address || "",
          }
        : storeProfile?.user.company ?? undefined;

      const useAdditionalEndpoint = (isShipper || isVehicleOwner) && userId > 0;
      const endpoint = useAdditionalEndpoint
        ? `users/additional-information/${userId}`
        : "users/profile";

      const res = await bffProxy<UserProfile | { updated?: boolean }>(endpoint, {
        method: "PUT",
        body: {
          firstName: values.firstName.trim(),
          middleName: values.middleName?.trim() || null,
          lastName: values.lastName.trim(),
          designation: values.designation?.trim() || undefined,
          panNumber: values.panNumber?.trim() || undefined,
          registrationNumber: values.registrationNumber?.trim() || undefined,
          businessType: values.businessType,
          shippingFrequency: values.shippingFrequency,
          licenseNumber: values.licenseNumber?.trim() || undefined,
          licenseExpiryDate: values.licenseExpiryDate
            ? dayjs(values.licenseExpiryDate).isValid()
              ? dayjs(values.licenseExpiryDate).format("YYYY-MM-DD")
              : String(values.licenseExpiryDate)
            : undefined,
          address: values.streetAddress?.trim() || "",
          userAddress: userAddressPayload,
          company: companyPayload,
          ...(isShipper || isVehicleOwner
            ? {
                documents: {
                  panVat: serializeUploadFiles(panFiles),
                  registration: serializeUploadFiles(registrationFiles),
                  companyLogo: serializeUploadFiles(logoFiles),
                  license: serializeUploadFiles(licenseFiles),
                  citizenshipFront: serializeUploadFiles(citizenshipFrontFiles),
                  citizenshipBack: serializeUploadFiles(citizenshipBackFiles),
                },
              }
            : {}),
          ...(isVehicleOwner
            ? {
                paymentMethod: paymentEntries,
                paymentMethods: preferredMethods,
              }
            : {}),
        },
      });

      if (!res.success) {
        message.error(res.error?.message || "Failed to update profile.");
        return;
      }

      if (res.data && "user" in res.data) {
        setStoreProfile(res.data);
      } else if (storeProfile) {
        setStoreProfile({
          ...storeProfile,
          user: {
            ...storeProfile.user,
            firstName: values.firstName.trim(),
            middleName: values.middleName?.trim() || null,
            lastName: values.lastName.trim(),
            address: values.streetAddress?.trim() || storeProfile.user.address,
            company: companyPayload ?? storeProfile.user.company,
          },
          userAddress: userAddressPayload,
        });
      }
      message.success("Profile updated successfully.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (values: PasswordFormValues) => {
    if (values.oldPassword === values.newPassword) {
      setPasswordError("New password cannot be the same as current password.");
      return;
    }

    setSavingPassword(true);
    setPasswordError(null);
    try {
      const res = await bffProxy("auth/password", {
        method: "PUT",
        body: {
          oldPassword: values.oldPassword,
          password: values.newPassword,
        },
      });

      if (!res.success) {
        const msg = res.error?.message || "Failed to change password.";
        setPasswordError(msg);
        message.error(msg);
        return;
      }

      passwordForm.resetFields();
      message.success("Password updated successfully.");
    } finally {
      setSavingPassword(false);
    }
  };

  const onboardingHref = isVehicleOwner
    ? "/additional-information-vehicle-owner"
    : "/additional-information";

  const profileSaveBar = (
    <div style={{ marginTop: 16 }}>
      <Button
        type="primary"
        htmlType="submit"
        size="large"
        icon={<SaveOutlined />}
        loading={savingProfile}
      >
        Save Profile
      </Button>
    </div>
  );

  const tabHeaders = [
    {
      key: "personal",
      label: (
        <span>
          <UserOutlined /> {isCompany ? "Company Details" : "Personal Details"}
        </span>
      ),
    },
    {
      key: "address",
      label: (
        <span>
          <EnvironmentOutlined /> Address Information
        </span>
      ),
    },
    ...(isShipper || isVehicleOwner
      ? [
          {
            key: "documents",
            label: (
              <span>
                <FileTextOutlined /> Documents
              </span>
            ),
          },
        ]
      : []),
    ...(isVehicleOwner
      ? [
          {
            key: "payment",
            label: (
              <span>
                <BankOutlined /> Payment Details
              </span>
            ),
          },
        ]
      : []),
    {
      key: "password",
      label: (
        <span>
          <LockOutlined /> Change Password
        </span>
      ),
    },
  ];

  return (
    <Spin spinning={loading && !storeProfile}>
      <div>
        <PageHeader
          title="My Profile"
          subtitle="Update your profile, address, documents, or account password"
          breadcrumbs={[
            { title: "Dashboard", href: "/" },
            { title: "Profile Information", href: "/user-profile" },
            { title: "My Profile" },
          ]}
          extra={
            (isShipper || isVehicleOwner) && (
              <Link href={onboardingHref}>
                <Button>Open Onboarding Wizard</Button>
              </Link>
            )
          }
        />

        <Card
          style={{
            borderRadius: 12,
            borderColor: color.BORDER_GREY,
            boxShadow: "0 1px 3px rgba(16, 24, 40, 0.05)",
          }}
        >
          <Tabs
            activeKey={activeTab}
            onChange={setActiveTab}
            items={tabHeaders}
            style={{ marginBottom: 16 }}
          />

          <Form
            form={profileForm}
            layout="vertical"
            onFinish={(vals) => void handleSaveProfile(vals)}
            style={{ display: activeTab === "password" ? "none" : "block" }}
          >
            <div style={{ display: activeTab === "personal" ? "block" : "none" }}>
              <Card
                size="small"
                title={isCompany ? "Company & Representative Details" : "Personal Details"}
                style={{ borderRadius: 10, backgroundColor: "#FCFCFD", maxWidth: 820 }}
              >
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
                    <Form.Item name="companyName" label="Company Name">
                      <Input size="large" placeholder="Optional" />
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
                  {isCompany && (
                    <>
                      <Col xs={24} sm={12}>
                        <Form.Item name="registrationNumber" label="Registration Number">
                          <Input size="large" placeholder="Company registration no." />
                        </Form.Item>
                      </Col>
                      <Col xs={24} sm={12}>
                        <Form.Item name="designation" label="Designation">
                          <Input size="large" placeholder="e.g., Operations Manager" />
                        </Form.Item>
                      </Col>
                    </>
                  )}
                </Row>
                {profileSaveBar}
              </Card>
            </div>

            <div style={{ display: activeTab === "address" ? "block" : "none" }}>
              <Card
                size="small"
                title="Nepal Administrative Address"
                style={{ borderRadius: 10, backgroundColor: "#FCFCFD", maxWidth: 820 }}
              >
                <Row gutter={16}>
                  <Col xs={24} sm={8}>
                    <Form.Item name="provinceId" label="State / Province">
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
                          profileForm.setFieldsValue({
                            districtId: undefined,
                            municipalityId: undefined,
                          });
                        }}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={8}>
                    <Form.Item name="districtId" label="District">
                      <Select
                        size="large"
                        loading={divisionsLoading}
                        showSearch
                        optionFilterProp="label"
                        placeholder="Select district"
                        options={districts.map((d) => ({ value: d.id, label: d.name }))}
                        onChange={(val: number) => {
                          setDistrictId(val);
                          profileForm.setFieldsValue({ municipalityId: undefined });
                        }}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={8}>
                    <Form.Item name="municipalityId" label="Local Level / Municipality">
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
                    <Form.Item name="streetAddress" label="Street Address">
                      <Input size="large" placeholder="Street, Ward, City" />
                    </Form.Item>
                  </Col>
                </Row>
                {profileSaveBar}
              </Card>
            </div>

            {(isShipper || isVehicleOwner) && (
              <div style={{ display: activeTab === "documents" ? "block" : "none" }}>
                <Card
                  size="small"
                  title="KYC & Company Documents"
                  style={{ borderRadius: 10, backgroundColor: "#FCFCFD", maxWidth: 820 }}
                >
                  {isVehicleOwner && (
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
                  )}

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
                    {isVehicleOwner && (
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
                    )}
                    {isCompany ? (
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
                    ) : (
                      isVehicleOwner && (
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
                      )
                    )}
                  </Row>
                  {profileSaveBar}
                </Card>
              </div>
            )}

            {isVehicleOwner && (
              <div style={{ display: activeTab === "payment" ? "block" : "none" }}>
                <Card
                  size="small"
                  title="Settlement & Payment Methods"
                  style={{ borderRadius: 10, backgroundColor: "#FCFCFD", maxWidth: 820 }}
                >
                  <div style={{ marginBottom: 16 }}>
                    <Typography.Text strong style={{ display: "block", marginBottom: 8 }}>
                      Preferred Settlement Channels
                    </Typography.Text>
                    <Checkbox.Group
                      value={preferredMethods}
                      onChange={(vals) => setPreferredMethods(vals.map(String))}
                      options={[
                        { label: "ConnectIPS", value: "CONNECT_IPS" },
                        { label: "NepalPay", value: "NEPAL_PAY" },
                        { label: "Bank Transfer", value: "BANK_TRANSFER" },
                      ]}
                    />
                  </div>

                  <Row gutter={12} style={{ marginBottom: 12 }}>
                    <Col xs={24} sm={8}>
                      <Select
                        size="large"
                        style={{ width: "100%" }}
                        placeholder="Select payment method"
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
                              : "Wallet ID / Mobile"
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
                          onClick={handleAddPaymentEntry}
                          block
                        >
                          Add
                        </Button>
                      </Col>
                    </Row>
                  )}

                  {paymentEntries.length > 0 && (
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
                  )}

                  {profileSaveBar}
                </Card>
              </div>
            )}
          </Form>

          <div style={{ display: activeTab === "password" ? "block" : "none" }}>
            <Card
              size="small"
              title="Update Account Password"
              style={{ borderRadius: 10, backgroundColor: "#FCFCFD", maxWidth: 520 }}
            >
              {passwordError && (
                <Alert
                  type="error"
                  showIcon
                  message={passwordError}
                  style={{ marginBottom: 16, borderRadius: 8 }}
                />
              )}
              <Form
                form={passwordForm}
                layout="vertical"
                onValuesChange={() => setPasswordError(null)}
                onFinish={(vals) => void handleChangePassword(vals)}
              >
                <Form.Item
                  name="oldPassword"
                  label="Current Password"
                  rules={[{ required: true, message: "Please input your current password!" }]}
                >
                  <Input.Password size="large" placeholder="Current password" />
                </Form.Item>

                <Form.Item
                  name="newPassword"
                  label="New Password"
                  rules={[
                    {
                      validator: async (_, val: string) => {
                        const err = validatePasswordStrength(val);
                        if (err) throw new Error(err);
                      },
                    },
                  ]}
                >
                  <Input.Password size="large" placeholder="New password" />
                </Form.Item>

                <Form.Item
                  name="confirmPassword"
                  label="Confirm New Password"
                  dependencies={["newPassword"]}
                  rules={[
                    { required: true, message: "Please confirm your new password!" },
                    ({ getFieldValue }) => ({
                      validator(_, value) {
                        if (!value || getFieldValue("newPassword") === value) {
                          return Promise.resolve();
                        }
                        return Promise.reject(new Error("Passwords do not match."));
                      },
                    }),
                  ]}
                >
                  <Input.Password size="large" placeholder="Confirm new password" />
                </Form.Item>

                <Form.Item style={{ marginBottom: 0 }}>
                  <Button
                    type="primary"
                    htmlType="submit"
                    size="large"
                    loading={savingPassword}
                  >
                    Update Password
                  </Button>
                </Form.Item>
              </Form>
            </Card>
          </div>
        </Card>
      </div>
    </Spin>
  );
}

export default MyProfileView;
