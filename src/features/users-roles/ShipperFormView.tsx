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
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import AccessRestrictedCard from "./AccessRestrictedCard";
import { normalizeShipper } from "./normalizers";
import { useAdminDivisions } from "./useAdminDivisions";
import { formatUserSaveError, isUniqueCheckDuplicate } from "./userValidationHelpers";

interface ContactPersonRow {
  key: string;
  name: string;
  contactNumber: string;
  designation: string;
  email: string;
}

export function ShipperFormView({ shipperId }: { shipperId?: string }) {
  const router = useRouter();
  const isEdit = Boolean(shipperId);
  const userProfile = useAppStore((s) => s.userProfile);
  const canAccess = hasPermission(userProfile, isEdit ? "shipper:update" : "shipper:create");

  const [form] = Form.useForm();
  const [businessType, setBusinessType] = useState<"INDIVIDUAL" | "COMPANY">("INDIVIDUAL");
  const [activeTab, setActiveTab] = useState<"details" | "documents">("details");

  const selectedState = Form.useWatch("state", form);
  const selectedDistrict = Form.useWatch("district", form);

  const { provinces, districts, municipalities, loading: divLoading, findDivisionId } =
    useAdminDivisions(selectedState, selectedDistrict);

  const [contacts, setContacts] = useState<ContactPersonRow[]>([]);
  const [editingContactKey, setEditingContactKey] = useState<string | null>(null);

  const [altContacts, setAltContacts] = useState<string[]>([]);
  const [altContactDraft, setAltContactDraft] = useState("");

  const [panFiles, setPanFiles] = useState<UploadFile[]>([]);
  const [logoFiles, setLogoFiles] = useState<UploadFile[]>([]);
  const [panVatFiles, setPanVatFiles] = useState<UploadFile[]>([]);
  const [regFiles, setRegFiles] = useState<UploadFile[]>([]);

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
        const res = await bffProxy<unknown>(`users/get-user/${shipperId}`);
        if (!active || !res.success || !res.data) return;
        const raw = res.data as Record<string, unknown>;
        const s = normalizeShipper(raw);
        const cat =
          s.shipperCategory?.toUpperCase() === "COMPANY" ? "COMPANY" : "INDIVIDUAL";
        setBusinessType(cat);
        setInitialEmail(s.email ?? "");
        setInitialContact(s.contactNumber ?? "");

        const userObj =
          typeof raw.user === "object" && raw.user !== null
            ? (raw.user as Record<string, unknown>)
            : raw;

        form.setFieldsValue({
          businessType: cat,
          firstName: String(userObj.firstName ?? ""),
          middleName: String(userObj.middleName ?? ""),
          lastName: String(userObj.lastName ?? ""),
          companyName: s.companyName,
          email: s.email,
          contactNumber:
            cat === "COMPANY" ? s.companyContactNumber || s.contactNumber : s.contactNumber,
          state: s.userAddress?.state,
          district: s.userAddress?.district,
          municipality: s.userAddress?.localLevel,
          streetAddress: s.userAddress?.streetAddress ?? "",
          panNumber: s.panNumber ?? "",
          registrationNumber: s.registrationNumber ?? "",
        });

        if (s.contactPerson?.length) {
          setContacts(
            s.contactPerson.map((c, idx) => ({
              key: c.key || String(idx),
              name: c.name,
              contactNumber: c.contactNumber,
              designation: c.designation,
              email: c.email,
            }))
          );
        }
        if (s.alternativeContacts?.length) {
          setAltContacts(s.alternativeContacts);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [canAccess, isEdit, shipperId, form]);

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
    const { firstName, middleName, lastName, contactNumber, designation, email } = cp as Record<
      string,
      string | undefined
    >;

    if (!firstName?.trim() || !lastName?.trim() || !contactNumber?.trim() || !designation?.trim() || !email?.trim()) {
      message.warning("Please complete First Name, Last Name, Contact Number, Designation, and Email.");
      return;
    }

    const duplicateNumber = contacts.some(
      (c) => c.contactNumber === contactNumber.trim() && c.key !== editingContactKey
    );
    if (duplicateNumber) {
      message.error("Contact number already exists in contact persons list.");
      return;
    }

    const fullName = [firstName, middleName, lastName].filter(Boolean).join(" ").trim();
    const row: ContactPersonRow = {
      key: editingContactKey || `${contactNumber.trim()}_${Date.now()}`,
      name: fullName,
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

  const handleEditContact = (row: ContactPersonRow) => {
    const parts = row.name.trim().split(/\s+/);
    const firstName = parts[0] ?? "";
    const lastName = parts.length > 1 ? parts[parts.length - 1] : "";
    const middleName = parts.length > 2 ? parts.slice(1, -1).join(" ") : "";
    setEditingContactKey(row.key);
    form.setFieldValue("contactPersonForm", {
      firstName,
      middleName,
      lastName,
      contactNumber: row.contactNumber,
      designation: row.designation,
      email: row.email,
    });
  };

  const handleAddAltContact = () => {
    const val = altContactDraft.trim();
    if (!/^[0-9]{10}$/.test(val)) {
      message.warning("Enter a valid 10-digit alternative contact number.");
      return;
    }
    if (altContacts.includes(val)) {
      message.warning("Alternative contact already added.");
      return;
    }
    setAltContacts((prev) => [...prev, val]);
    setAltContactDraft("");
  };

  const handleNext = async () => {
    try {
      await form.validateFields(
        businessType === "COMPANY"
          ? ["businessType", "companyName", "contactNumber", "email", "state", "district", "municipality"]
          : ["businessType", "firstName", "lastName", "email", "contactNumber", "state", "district", "municipality"]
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

      const normalizedContact = String(vals.contactNumber ?? "").trim();
      const normalizedEmail = String(vals.email ?? "").trim();

      if (!isEdit) {
        const [contactOk, emailOk] = await Promise.all([
          checkUniqueContact(normalizedContact),
          checkUniqueEmail(normalizedEmail),
        ]);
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

      const adminDivId = findDivisionId(vals.state, vals.district, vals.municipality);
      const payload = {
        contactNumber: normalizedContact,
        ...(businessType === "INDIVIDUAL"
          ? {
              firstName: vals.firstName,
              middleName: vals.middleName || "",
              lastName: vals.lastName,
              PANNumber: vals.panNumber || undefined,
              PANImage: extractMediaId(panFiles),
              alternativeContacts: altContacts,
            }
          : {
              company: {
                companyName: vals.companyName,
                companyContactNumber: normalizedContact,
                registrationNumber: vals.registrationNumber || undefined,
                PANVATNumber: vals.panNumber || undefined,
                logo: extractMediaId(logoFiles),
                PANVATImage: extractMediaId(panVatFiles),
                registrationImage: extractMediaId(regFiles),
              },
              contactPerson: contacts.map((c) => ({
                name: c.name,
                contactNumber: c.contactNumber,
                designation: c.designation,
                email: c.email,
              })),
            }),
        email: normalizedEmail,
        address: {
          streetAddress: vals.streetAddress || "",
          administrativeDivision: {
            administrativeDivisionId: adminDivId,
            state: vals.state,
            district: vals.district,
            municipality: vals.municipality,
          },
        },
        role: "SHIPPER",
        shipperType: "GUEST",
        shipperCategory: businessType,
      };

      const res = isEdit
        ? await bffProxy(`users/${shipperId}`, {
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
            ? "Shipper edited successfully."
            : "Shipper created and unique onboarding link sent."
        );
        router.push("/shipper");
      } else {
        const formatted = formatUserSaveError(res.error?.message, "Failed to save shipper.");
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
        subtitle={`You do not have permission (${isEdit ? "shipper:update" : "shipper:create"}) to ${
          isEdit ? "edit" : "create"
        } shippers.`}
      />
    );
  }

  return (
    <div>
      <PageHeader
        title={isEdit ? "Edit Shipper" : "Create Shipper"}
        subtitle="Please fill up the information in order to create or update a shipper."
        showBack
        backHref="/shipper"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Shippers", href: "/shipper" },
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
                              onChange={(val: "INDIVIDUAL" | "COMPANY") => {
                                setBusinessType(val);
                              }}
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
                                  { required: true, message: "Please enter your company name!" },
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
                                rules={[
                                  { required: true, message: "Please enter valid email!" },
                                  { type: "email", message: "Invalid email" },
                                ]}
                              >
                                <Input
                                  disabled={isEdit}
                                  placeholder="company@example.com"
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
                                  { required: true, message: "Please input your first name!" },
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
                                  { required: true, message: "Please input your last name!" },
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
                                rules={[
                                  { required: true, message: "Please enter valid email!" },
                                  { type: "email", message: "Invalid email" },
                                ]}
                              >
                                <Input
                                  disabled={isEdit}
                                  placeholder="shipper@example.com"
                                  onBlur={(e) => void checkUniqueEmail(e.target.value)}
                                />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={12}>
                              <Form.Item
                                name="contactNumber"
                                label="Contact Number"
                                rules={[
                                  { required: true, message: "Please input contact number!" },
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
                                  municipality: undefined,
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
                              onChange={() => {
                                form.setFieldValue("municipality", undefined);
                              }}
                              options={districts.map((d) => ({ label: d, value: d }))}
                            />
                          </Form.Item>
                        </Col>
                      </Row>
                      <Row gutter={16}>
                        <Col xs={24} md={12}>
                          <Form.Item
                            name="municipality"
                            label="Local Level"
                            rules={[
                              { required: true, message: "Please select your local level!" },
                            ]}
                          >
                            <Select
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
                            <Col xs={24} md={8}>
                              <Form.Item
                                name={["contactPersonForm", "firstName"]}
                                label="First Name"
                              >
                                <Input placeholder="First name" />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={8}>
                              <Form.Item
                                name={["contactPersonForm", "middleName"]}
                                label="Middle Name"
                              >
                                <Input placeholder="Middle name" />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={8}>
                              <Form.Item
                                name={["contactPersonForm", "lastName"]}
                                label="Last Name"
                              >
                                <Input placeholder="Last name" />
                              </Form.Item>
                            </Col>
                          </Row>
                          <Row gutter={16}>
                            <Col xs={24} md={8}>
                              <Form.Item
                                name={["contactPersonForm", "contactNumber"]}
                                label="Contact Number"
                              >
                                <Input placeholder="98XXXXXXXX" />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={8}>
                              <Form.Item
                                name={["contactPersonForm", "designation"]}
                                label="Designation"
                              >
                                <Input placeholder="Designation" />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={8}>
                              <Form.Item name={["contactPersonForm", "email"]} label="Email">
                                <Input placeholder="contact@company.com" />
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
                                { title: "Name", dataIndex: "name", key: "name" },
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
                                        onClick={() => handleEditContact(rec)}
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
                      {businessType === "INDIVIDUAL" && (
                        <div style={{ marginBottom: 20 }}>
                          <Typography.Title level={5}>Contact</Typography.Title>
                          <Row gutter={12} align="bottom">
                            <Col xs={24} md={16}>
                              <Form.Item label="Alternative Contact" style={{ marginBottom: 8 }}>
                                <Input
                                  value={altContactDraft}
                                  onChange={(e) => setAltContactDraft(e.target.value)}
                                  placeholder="98XXXXXXXX"
                                />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={8} style={{ marginBottom: 8 }}>
                              <Button onClick={handleAddAltContact}>
                                Add Alternative Contact
                              </Button>
                            </Col>
                          </Row>
                          {altContacts.length > 0 && (
                            <Table
                              rowKey={(r) => r.number}
                              pagination={false}
                              dataSource={altContacts.map((num) => ({ number: num }))}
                              columns={[
                                {
                                  title: "Contact Number",
                                  dataIndex: "number",
                                  key: "number",
                                },
                                {
                                  title: "Action",
                                  key: "action",
                                  render: (_, rec) => (
                                    <Button
                                      type="text"
                                      danger
                                      size="small"
                                      onClick={() =>
                                        setAltContacts((prev) =>
                                          prev.filter((n) => n !== rec.number)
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
                        </div>
                      )}

                      <Typography.Title level={5}>Documents</Typography.Title>
                      {businessType === "INDIVIDUAL" ? (
                        <>
                          <Row gutter={16}>
                            <Col xs={24} md={12}>
                              <Form.Item name="panNumber" label="PAN Number">
                                <Input placeholder="Enter PAN number" />
                              </Form.Item>
                            </Col>
                          </Row>
                          <Row gutter={16}>
                            <Col xs={24} md={12}>
                              <Form.Item label="PAN Photo">
                                <FileUploadField
                                  value={panFiles}
                                  onChange={setPanFiles}
                                  maxFiles={1}
                                  uploadEndpoint="/api/bff/proxy/media/upload/v2"
                                  label="Upload PAN Photo"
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
                                <Input placeholder="Company registration number" />
                              </Form.Item>
                            </Col>
                            <Col xs={24} md={12}>
                              <Form.Item name="panNumber" label="PAN/VAT NUMBER">
                                <Input placeholder="Enter PAN/VAT number" />
                              </Form.Item>
                            </Col>
                          </Row>
                          <Row gutter={[16, 16]}>
                            <Col xs={24} md={8}>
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
                            <Col xs={24} md={8}>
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
                            <Col xs={24} md={8}>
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
                <Button onClick={() => router.push("/shipper")}>Cancel</Button>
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

export default ShipperFormView;
