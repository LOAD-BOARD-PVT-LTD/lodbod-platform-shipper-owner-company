"use client";

import React, { useEffect, useState } from "react";
import { DeleteOutlined, EditOutlined, PlusOutlined } from "@ant-design/icons";
import {
  Button,
  Card,
  Col,
  Divider,
  Form,
  Input,
  Row,
  Select,
  Space,
  Spin,
  Table,
  Tabs,
  Typography,
} from "antd";
import type { UploadFile } from "antd/es/upload/interface";
import { useRouter } from "next/navigation";
import { hasPermission } from "@/core/auth/rbac";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import FileUploadField from "@/features/shared/components/FileUploadField";
import NepaliDateInput from "@/features/shared/components/NepaliDateInput";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import AccessRestrictedCard from "./AccessRestrictedCard";
import { normalizeVehicleOwner } from "./normalizers";
import { useAdminDivisions } from "./useAdminDivisions";
import { formatUserSaveError, isUniqueCheckDuplicate } from "./userValidationHelpers";
import { unwrapList } from "./utils";

interface ContactPersonRow {
  key: string;
  name: string;
  contactNumber: string;
  designation: string;
  email: string;
}

export function VehicleOwnerFormView({ ownerId }: { ownerId?: string }) {
  const router = useRouter();
  const isEdit = Boolean(ownerId);
  const userProfile = useAppStore((s) => s.userProfile);
  const canAccess = hasPermission(
    userProfile,
    isEdit ? "vehicle_owner:update" : "vehicle_owner:create"
  );

  const [form] = Form.useForm();
  const [businessType, setBusinessType] = useState<"INDIVIDUAL" | "COMPANY">("INDIVIDUAL");
  const [activeTab, setActiveTab] = useState<"details" | "documents">("details");

  const selectedState = Form.useWatch("state", form);
  const selectedDistrict = Form.useWatch("district", form);

  const { provinces, districts, municipalities, loading: divLoading } = useAdminDivisions(
    selectedState,
    selectedDistrict
  );

  const [contacts, setContacts] = useState<ContactPersonRow[]>([]);
  const [editingContactKey, setEditingContactKey] = useState<string | null>(null);
  const [licenseExpiry, setLicenseExpiry] = useState<string | null>(null);

  const [citizenshipFrontFiles, setCitizenshipFrontFiles] = useState<UploadFile[]>([]);
  const [citizenshipBackFiles, setCitizenshipBackFiles] = useState<UploadFile[]>([]);
  const [panFiles, setPanFiles] = useState<UploadFile[]>([]);
  const [logoFiles, setLogoFiles] = useState<UploadFile[]>([]);
  const [panVatFiles, setPanVatFiles] = useState<UploadFile[]>([]);
  const [regFiles, setRegFiles] = useState<UploadFile[]>([]);
  const [licenseFiles, setLicenseFiles] = useState<UploadFile[]>([]);

  const [initialEmail, setInitialEmail] = useState("");
  const [initialContact, setInitialContact] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!canAccess || !isEdit) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        let rawFound: unknown = null;
        const userRes = await bffProxy<unknown>(`users/get-user/${ownerId}`);
        if (userRes.success && userRes.data) {
          rawFound = userRes.data;
        } else {
          const listRes = await bffProxy<unknown>("auth/vehicle-owners", {
            query: { page: 1, limit: 100 },
          });
          if (listRes.success && listRes.data) {
            const list = unwrapList<Record<string, unknown>>(listRes.data, [
              "vehicleOwners",
              "data",
              "items",
            ]);
            rawFound =
              list.find(
                (o) =>
                  String(o.vehicleOwnerId) === String(ownerId) ||
                  String(
                    typeof o.userId === "object" && o.userId !== null
                      ? (o.userId as Record<string, unknown>).userId
                      : o.userId
                  ) === String(ownerId)
              ) ?? null;
          }
        }

        if (!active || !rawFound) return;
        const raw = rawFound as Record<string, unknown>;
        const vo = normalizeVehicleOwner(raw);
        const cat =
          vo.vehicleOwnerCategory?.toUpperCase() === "COMPANY" || vo.companyName
            ? "COMPANY"
            : "INDIVIDUAL";
        setBusinessType(cat);
        setInitialEmail(vo.email ?? "");
        setInitialContact(vo.contactNumber ?? "");

        const nestedUser =
          typeof raw.user === "object" && raw.user !== null
            ? (raw.user as Record<string, unknown>)
            : typeof raw.userId === "object" && raw.userId !== null
            ? (raw.userId as Record<string, unknown>)
            : raw;

        const nameParts = vo.fullName !== "—" ? vo.fullName.split(/\s+/) : [];
        form.setFieldsValue({
          businessType: cat,
          firstName: String(nestedUser.firstName ?? nameParts[0] ?? ""),
          middleName: String(nestedUser.middleName ?? ""),
          lastName: String(
            nestedUser.lastName ?? (nameParts.length > 1 ? nameParts[nameParts.length - 1] : "")
          ),
          companyName: vo.companyName ?? "",
          email: vo.email ?? "",
          contactNumber:
            cat === "COMPANY" ? vo.companyContactNumber || vo.contactNumber : vo.contactNumber,
          state: vo.userAddress?.state,
          district: vo.userAddress?.district,
          localLevel: vo.userAddress?.localLevel,
          streetAddress: vo.userAddress?.streetAddress ?? "",
          panNumber: vo.panNumber ?? "",
          citizenshipNumber: String(raw.citizenshipNumber ?? ""),
          licenseNumber: String(raw.licenseNumber ?? ""),
        });
        if (raw.licenseExpiryDate) {
          setLicenseExpiry(String(raw.licenseExpiryDate));
        }
        if (vo.contactPerson?.length) {
          setContacts(
            vo.contactPerson.map((c, idx) => ({
              key: c.key || String(idx),
              name: c.name,
              contactNumber: c.contactNumber,
              designation: c.designation,
              email: c.email,
            }))
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [canAccess, isEdit, ownerId, form]);

  const checkUniqueEmail = async (email: string): Promise<boolean> => {
    const val = email.trim();
    if (!val || (isEdit && val === initialEmail)) return true;
    const res = await bffProxy<unknown>("users/unique-email", {
      method: "PUT",
      body: { email: val },
    });
    const check = isUniqueCheckDuplicate(res, "This email address is already registered.");
    if (check.duplicate) {
      form.setFields([{ name: "email", errors: [check.message!] }]);
      return false;
    }
    form.setFields([{ name: "email", errors: [] }]);
    return true;
  };

  const checkUniqueContact = async (contactNumber: string): Promise<boolean> => {
    const val = contactNumber.trim();
    if (!val || !/^[0-9]{10}$/.test(val) || (isEdit && val === initialContact)) return true;
    const res = await bffProxy<unknown>("users/unique-contact-number", {
      method: "PUT",
      body: { contactNumber: val },
    });
    const check = isUniqueCheckDuplicate(
      res,
      "This contact number is already registered to an active account."
    );
    if (check.duplicate) {
      form.setFields([{ name: "contactNumber", errors: [check.message!] }]);
      return false;
    }
    form.setFields([{ name: "contactNumber", errors: [] }]);
    return true;
  };

  const handleAddOrUpdateContact = () => {
    const cp = form.getFieldValue("contactPersonForm") ?? {};
    const { name, contactNumber, designation, email } = cp as Record<string, string | undefined>;
    if (!name?.trim() || !contactNumber?.trim() || !designation?.trim() || !email?.trim()) {
      message.warning("Please complete Contact Name, Contact Number, Designation, and Email.");
      return;
    }
    const row: ContactPersonRow = {
      key: editingContactKey || `${contactNumber.trim()}_${Date.now()}`,
      name: name.trim(),
      contactNumber: contactNumber.trim(),
      designation: designation.trim(),
      email: email.trim(),
    };
    setContacts((prev) =>
      editingContactKey
        ? prev.map((c) => (c.key === editingContactKey ? row : c))
        : [...prev, row]
    );
    setEditingContactKey(null);
    form.setFieldValue("contactPersonForm", {});
  };

  const handleNext = async () => {
    try {
      await form.validateFields(
        businessType === "COMPANY"
          ? ["businessType", "companyName", "contactNumber", "state", "district"]
          : ["businessType", "firstName", "lastName", "contactNumber", "state", "district"]
      );
      setActiveTab("documents");
    } catch {
      message.error("Please fill all required fields before proceeding.");
    }
  };

  const extractMediaId = (files: UploadFile[]): number | undefined => {
    const first = files[0]?.response as Record<string, unknown> | undefined;
    const id = first?.mediaId ?? (first?.data as Record<string, unknown> | undefined)?.mediaId;
    return id ? Number(id) : undefined;
  };

  const handleSubmit = async () => {
    try {
      const vals = await form.validateFields();
      setSubmitting(true);

      if (!isEdit) {
        const contactOk = await checkUniqueContact(String(vals.contactNumber ?? ""));
        const emailOk = vals.email ? await checkUniqueEmail(String(vals.email)) : true;
        if (!contactOk || !emailOk) {
          setActiveTab("details");
          message.error(
            !contactOk
              ? "This contact number is already registered to an active account."
              : "This email address is already registered to an active account."
          );
          return;
        }
      }

      const payload = {
        email: vals.email || undefined,
        contactNumber: vals.contactNumber,
        ...(businessType === "INDIVIDUAL"
          ? {
              firstName: vals.firstName,
              middleName: vals.middleName || "",
              lastName: vals.lastName,
              PANNumber: vals.panNumber || undefined,
              PAN: extractMediaId(panFiles),
              citizenshipNumber: vals.citizenshipNumber || undefined,
              citizenshipFront: extractMediaId(citizenshipFrontFiles),
              citizenshipBack: extractMediaId(citizenshipBackFiles),
              licenseNumber: vals.licenseNumber || undefined,
              licenseExpiryDate: licenseExpiry || undefined,
              licenseImageId: extractMediaId(licenseFiles),
            }
          : {
              company: {
                companyName: vals.companyName,
                companyContactNumber: vals.contactNumber,
                email: vals.email || undefined,
                logo: extractMediaId(logoFiles),
                PANVATNumber: vals.panNumber || undefined,
                PANVATImage: extractMediaId(panVatFiles),
                registrationNumber: vals.registrationNumber || undefined,
                registrationImage: extractMediaId(regFiles),
              },
              licenseNumber: vals.licenseNumber || undefined,
              licenseExpiryDate: licenseExpiry || undefined,
              licenseImageId: extractMediaId(licenseFiles),
              contactPerson: contacts.map((c) => ({
                name: c.name,
                contactNumber: c.contactNumber,
                designation: c.designation,
                email: c.email,
              })),
            }),
        userAddress: {
          state: vals.state,
          district: vals.district,
          localLevel: vals.localLevel || "",
          streetAddress: vals.streetAddress || "",
        },
        role: "VEHICLE_OWNER",
        vehicleOwnerCategory: businessType,
      };

      const res = isEdit
        ? await bffProxy(`users/${ownerId}`, {
            method: "PUT",
            body: payload,
          })
        : await bffProxy("users", {
            method: "POST",
            body: payload,
          });

      if (res.success) {
        message.success(
          isEdit
            ? "Vehicle Owner edited successfully."
            : "Vehicle Owner created and invitation sent."
        );
        router.push("/vehicle-owner");
      } else {
        const formatted = formatUserSaveError(
          res.error?.message,
          "Failed to save vehicle owner."
        );
        if (formatted.field) {
          form.setFields([{ name: formatted.field, errors: [formatted.message] }]);
          if (formatted.field === "contactNumber" || formatted.field === "email") {
            setActiveTab("details");
          }
        }
        message.error(formatted.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!canAccess) {
    return (
      <AccessRestrictedCard
        subtitle={`You do not have permission (${
          isEdit ? "vehicle_owner:update" : "vehicle_owner:create"
        }) to ${isEdit ? "edit" : "create"} vehicle owners.`}
      />
    );
  }

  return (
    <div>
      <PageHeader
        title={isEdit ? "Edit Vehicle Owner" : "Create Vehicle Owner"}
        subtitle="Configure carrier details, address, and compliance documents"
        showBack
        backHref="/vehicle-owner"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Vehicle Owner", href: "/vehicle-owner" },
          { title: isEdit ? "Edit" : "Create" },
        ]}
      />

      <Spin spinning={loading}>
        <Card style={{ maxWidth: 960, borderRadius: 12 }}>
          <Form
            form={form}
            layout="vertical"
            initialValues={{ businessType: "INDIVIDUAL" }}
          >
            <Tabs
              activeKey={activeTab}
              onChange={(k) => setActiveTab(k as "details" | "documents")}
              items={[
                {
                  key: "details",
                  label:
                    businessType === "INDIVIDUAL" ? "Personal Details" : "Company Details",
                  children: (
                    <>
                      <Row gutter={16}>
                        <Col xs={24} md={12}>
                          <Form.Item
                            name="businessType"
                            label="Business Type"
                            rules={[{ required: true, message: "Select business type" }]}
                          >
                            <Select
                              onChange={(val: "INDIVIDUAL" | "COMPANY") => setBusinessType(val)}
                              options={[
                                { label: "Individual", value: "INDIVIDUAL" },
                                { label: "Company", value: "COMPANY" },
                              ]}
                            />
                          </Form.Item>
                        </Col>
                      </Row>

                      <Divider style={{ margin: "12px 0 20px" }} />

                      {businessType === "COMPANY" ? (
                        <>
                          <Typography.Title level={5} style={{ marginBottom: 12 }}>
                            Company Details
                          </Typography.Title>
                          <Row gutter={16}>
                            <Col xs={24} md={12}>
                              <Form.Item
                                name="companyName"
                                label="Company Name"
                                rules={[
                                  { required: true, message: "Please enter company name!" },
                                ]}
                              >
                                <Input placeholder="Enter company name" />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={12}>
                              <Form.Item
                                name="contactNumber"
                                label="Company Contact Number"
                                rules={[
                                  {
                                    required: true,
                                    message: "Please enter company contact number!",
                                  },
                                  { pattern: /^[0-9]{10}$/, message: "Enter 10 digits" },
                                ]}
                              >
                                <Input
                                  disabled={isEdit}
                                  placeholder="98XXXXXXXX"
                                  onBlur={(e) => void checkUniqueContact(e.target.value)}
                                />
                              </Form.Item>
                            </Col>
                          </Row>
                          <Row gutter={16}>
                            <Col xs={24} md={12}>
                              <Form.Item
                                name="email"
                                label="Email"
                                rules={[{ type: "email", message: "Invalid email" }]}
                              >
                                <Input
                                  placeholder="owner@carrier.com"
                                  onBlur={(e) => void checkUniqueEmail(e.target.value)}
                                />
                              </Form.Item>
                            </Col>
                          </Row>
                        </>
                      ) : (
                        <>
                          <Typography.Title level={5} style={{ marginBottom: 12 }}>
                            Personal Details
                          </Typography.Title>
                          <Row gutter={16}>
                            <Col xs={24} md={8}>
                              <Form.Item
                                name="firstName"
                                label="First Name"
                                rules={[
                                  { required: true, message: "Please enter your first name!" },
                                ]}
                              >
                                <Input placeholder="First name" />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={8}>
                              <Form.Item name="middleName" label="Middle Name">
                                <Input placeholder="Middle name (optional)" />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={8}>
                              <Form.Item
                                name="lastName"
                                label="Last Name"
                                rules={[
                                  { required: true, message: "Please enter your last name!" },
                                ]}
                              >
                                <Input placeholder="Last name" />
                              </Form.Item>
                            </Col>
                          </Row>
                          <Row gutter={16}>
                            <Col xs={24} md={12}>
                              <Form.Item
                                name="email"
                                label="Email"
                                rules={[{ type: "email", message: "Invalid email" }]}
                              >
                                <Input
                                  placeholder="owner@carrier.com"
                                  onBlur={(e) => void checkUniqueEmail(e.target.value)}
                                />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={12}>
                              <Form.Item
                                name="contactNumber"
                                label="Contact Number"
                                rules={[
                                  { required: true, message: "Please enter contact number!" },
                                  { pattern: /^[0-9]{10}$/, message: "Enter 10 digits" },
                                ]}
                              >
                                <Input
                                  disabled={isEdit}
                                  placeholder="98XXXXXXXX"
                                  onBlur={(e) => void checkUniqueContact(e.target.value)}
                                />
                              </Form.Item>
                            </Col>
                          </Row>
                        </>
                      )}

                      <Typography.Title level={5} style={{ marginTop: 8, marginBottom: 12 }}>
                        Address
                      </Typography.Title>
                      <Row gutter={16}>
                        <Col xs={24} md={12}>
                          <Form.Item
                            name="state"
                            label="State"
                            rules={[{ required: true, message: "Please select your province!" }]}
                          >
                            <Select
                              loading={divLoading}
                              placeholder="Select state / province"
                              onChange={() => {
                                form.setFieldsValue({
                                  district: undefined,
                                  localLevel: undefined,
                                });
                              }}
                              options={provinces.map((p, idx) => ({
                                label: `Province ${idx + 1} - ${p}`,
                                value: p,
                              }))}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                          <Form.Item
                            name="district"
                            label="District"
                            rules={[{ required: true, message: "Please select your district!" }]}
                          >
                            <Select
                              loading={divLoading}
                              placeholder="Select district"
                              disabled={!selectedState}
                              onChange={() => form.setFieldValue("localLevel", undefined)}
                              options={districts.map((d) => ({ label: d, value: d }))}
                            />
                          </Form.Item>
                        </Col>
                      </Row>
                      <Row gutter={16}>
                        <Col xs={24} md={12}>
                          <Form.Item name="localLevel" label="Local Level">
                            <Select
                              allowClear
                              showSearch
                              loading={divLoading}
                              placeholder="Select local level"
                              disabled={!selectedDistrict}
                              options={municipalities.map((m) => ({ label: m, value: m }))}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                          <Form.Item name="streetAddress" label="Street Address">
                            <Input placeholder="Enter street address" />
                          </Form.Item>
                        </Col>
                      </Row>

                      {businessType === "COMPANY" && (
                        <>
                          <Typography.Title level={5} style={{ marginTop: 8, marginBottom: 12 }}>
                            Contact Person
                          </Typography.Title>
                          <Row gutter={16}>
                            <Col xs={24} md={12}>
                              <Form.Item name={["contactPersonForm", "name"]} label="Contact Name">
                                <Input placeholder="Full name" />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={12}>
                              <Form.Item
                                name={["contactPersonForm", "contactNumber"]}
                                label="Contact Number"
                              >
                                <Input placeholder="98XXXXXXXX" />
                              </Form.Item>
                            </Col>
                          </Row>
                          <Row gutter={16}>
                            <Col xs={24} md={12}>
                              <Form.Item
                                name={["contactPersonForm", "designation"]}
                                label="Designation"
                              >
                                <Input placeholder="Designation" />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={12}>
                              <Form.Item name={["contactPersonForm", "email"]} label="Email">
                                <Input placeholder="contact@carrier.com" />
                              </Form.Item>
                            </Col>
                          </Row>
                          <div style={{ textAlign: "right", marginBottom: 16 }}>
                            <Button
                              icon={<PlusOutlined />}
                              onClick={handleAddOrUpdateContact}
                            >
                              {editingContactKey
                                ? "Update Contact Person"
                                : "Add Contact Person"}
                            </Button>
                          </div>

                          {contacts.length > 0 && (
                            <Table<ContactPersonRow>
                              rowKey="key"
                              pagination={false}
                              dataSource={contacts}
                              style={{ marginBottom: 16 }}
                              columns={[
                                { title: "Contact Name", dataIndex: "name", key: "name" },
                                {
                                  title: "Contact Number",
                                  dataIndex: "contactNumber",
                                  key: "contactNumber",
                                },
                                {
                                  title: "Designation",
                                  dataIndex: "designation",
                                  key: "designation",
                                },
                                { title: "Email", dataIndex: "email", key: "email" },
                                {
                                  title: "Action",
                                  key: "action",
                                  render: (_, rec) => (
                                    <Space>
                                      <Button
                                        type="text"
                                        size="small"
                                        icon={<EditOutlined />}
                                        onClick={() => {
                                          setEditingContactKey(rec.key);
                                          form.setFieldValue("contactPersonForm", rec);
                                        }}
                                      >
                                        Edit
                                      </Button>
                                      <Button
                                        type="text"
                                        danger
                                        size="small"
                                        icon={<DeleteOutlined />}
                                        onClick={() =>
                                          setContacts((prev) =>
                                            prev.filter((c) => c.key !== rec.key)
                                          )
                                        }
                                      >
                                        Delete
                                      </Button>
                                    </Space>
                                  ),
                                },
                              ]}
                            />
                          )}
                        </>
                      )}
                    </>
                  ),
                },
                {
                  key: "documents",
                  label: "Documents",
                  children: (
                    <>
                      <Typography.Title level={5}>Documents</Typography.Title>
                      {businessType === "INDIVIDUAL" ? (
                        <>
                          <Row gutter={16}>
                            <Col xs={24} md={12}>
                              <Form.Item name="citizenshipNumber" label="Citizenship Number">
                                <Input placeholder="Citizenship number" />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={12}>
                              <Form.Item name="panNumber" label="PAN Number">
                                <Input placeholder="PAN number" />
                              </Form.Item>
                            </Col>
                          </Row>
                          <Row gutter={16}>
                            <Col xs={24} md={12}>
                              <Form.Item name="licenseNumber" label="License Number">
                                <Input placeholder="License number" />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={12}>
                              <Form.Item label="License Expiry Date">
                                <NepaliDateInput
                                  value={licenseExpiry}
                                  onChange={(ad) => setLicenseExpiry(ad)}
                                />
                              </Form.Item>
                            </Col>
                          </Row>
                          <Row gutter={[16, 16]}>
                            <Col xs={24} md={6}>
                              <Form.Item label="PAN Photo">
                                <FileUploadField
                                  value={panFiles}
                                  onChange={setPanFiles}
                                  maxFiles={1}
                                  uploadEndpoint="/api/bff/proxy/media/upload/v2"
                                  label="Upload PAN"
                                />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={6}>
                              <Form.Item label="Citizenship Front">
                                <FileUploadField
                                  value={citizenshipFrontFiles}
                                  onChange={setCitizenshipFrontFiles}
                                  maxFiles={1}
                                  uploadEndpoint="/api/bff/proxy/media/upload/v2"
                                  label="Upload Front"
                                />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={6}>
                              <Form.Item label="Citizenship Back">
                                <FileUploadField
                                  value={citizenshipBackFiles}
                                  onChange={setCitizenshipBackFiles}
                                  maxFiles={1}
                                  uploadEndpoint="/api/bff/proxy/media/upload/v2"
                                  label="Upload Back"
                                />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={6}>
                              <Form.Item label="Driving License">
                                <FileUploadField
                                  value={licenseFiles}
                                  onChange={setLicenseFiles}
                                  maxFiles={1}
                                  uploadEndpoint="/api/bff/proxy/media/upload/v2"
                                  label="Upload License"
                                />
                              </Form.Item>
                            </Col>
                          </Row>
                        </>
                      ) : (
                        <>
                          <Row gutter={16}>
                            <Col xs={24} md={12}>
                              <Form.Item name="registrationNumber" label="Registration Number">
                                <Input placeholder="Registration number" />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={12}>
                              <Form.Item name="panNumber" label="PAN/VAT Number">
                                <Input placeholder="PAN/VAT number" />
                              </Form.Item>
                            </Col>
                          </Row>
                          <Row gutter={16}>
                            <Col xs={24} md={12}>
                              <Form.Item name="licenseNumber" label="License Number">
                                <Input placeholder="License number" />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={12}>
                              <Form.Item label="License Expiry Date">
                                <NepaliDateInput
                                  value={licenseExpiry}
                                  onChange={(ad) => setLicenseExpiry(ad)}
                                />
                              </Form.Item>
                            </Col>
                          </Row>
                          <Row gutter={[16, 16]}>
                            <Col xs={24} md={6}>
                              <Form.Item label="Company Logo">
                                <FileUploadField
                                  value={logoFiles}
                                  onChange={setLogoFiles}
                                  maxFiles={1}
                                  uploadEndpoint="/api/bff/proxy/media/upload/v2"
                                  label="Upload Logo"
                                />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={6}>
                              <Form.Item label="PAN/VAT Document">
                                <FileUploadField
                                  value={panVatFiles}
                                  onChange={setPanVatFiles}
                                  maxFiles={1}
                                  uploadEndpoint="/api/bff/proxy/media/upload/v2"
                                  label="Upload PAN/VAT"
                                />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={6}>
                              <Form.Item label="Registration Document">
                                <FileUploadField
                                  value={regFiles}
                                  onChange={setRegFiles}
                                  maxFiles={1}
                                  uploadEndpoint="/api/bff/proxy/media/upload/v2"
                                  label="Upload Registration"
                                />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={6}>
                              <Form.Item label="Driving License">
                                <FileUploadField
                                  value={licenseFiles}
                                  onChange={setLicenseFiles}
                                  maxFiles={1}
                                  uploadEndpoint="/api/bff/proxy/media/upload/v2"
                                  label="Upload License"
                                />
                              </Form.Item>
                            </Col>
                          </Row>
                        </>
                      )}
                    </>
                  ),
                },
              ]}
            />

            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
              <Space>
                <Button onClick={() => router.push("/vehicle-owner")}>Cancel</Button>
                {activeTab === "documents" && (
                  <Button onClick={() => setActiveTab("details")}>Go Back</Button>
                )}
                {activeTab === "details" ? (
                  <>
                    <Button type="primary" onClick={() => void handleNext()}>
                      Next
                    </Button>
                    {isEdit && (
                      <Button
                        type="primary"
                        loading={submitting}
                        onClick={() => void handleSubmit()}
                      >
                        Update
                      </Button>
                    )}
                  </>
                ) : (
                  <Button
                    type="primary"
                    loading={submitting}
                    onClick={() => void handleSubmit()}
                  >
                    {isEdit ? "Update" : "Submit"}
                  </Button>
                )}
              </Space>
            </div>
          </Form>
        </Card>
      </Spin>
    </div>
  );
}

export default VehicleOwnerFormView;
