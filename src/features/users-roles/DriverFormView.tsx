"use client";

import React, { useEffect, useState } from "react";
import { Button, Card, Col, Form, Input, Row, Select, Space, Spin, Tabs, Typography } from "antd";
import type { UploadFile } from "antd/es/upload/interface";
import { useRouter } from "next/navigation";
import { hasPermission, isVehicleOwner } from "@/core/auth/rbac";
import { useAppStore } from "@/core/store/useAppStore";
import { appMessage as message } from "@/core/theme/feedback";
import FileUploadField from "@/features/shared/components/FileUploadField";
import NepaliDateInput from "@/features/shared/components/NepaliDateInput";
import PageHeader from "@/features/shared/components/PageHeader";
import { bffProxy } from "@/features/shared/utils/bffClient";
import AccessRestrictedCard from "./AccessRestrictedCard";
import {
  normalizeDriver,
  normalizeVehicleOwner,
  type NormalizedVehicleOwner,
} from "./normalizers";
import { useAdminDivisions } from "./useAdminDivisions";
import { formatUserSaveError, isUniqueCheckDuplicate } from "./userValidationHelpers";
import { unwrapList } from "./utils";

export function DriverFormView({ driverId }: { driverId?: string }) {
  const router = useRouter();
  const isEdit = Boolean(driverId);
  const userProfile = useAppStore((s) => s.userProfile);
  const voUser = isVehicleOwner(userProfile);
  const canAccess = hasPermission(userProfile, isEdit ? "driver:update" : "driver:create");

  const [form] = Form.useForm();
  const [activeTab, setActiveTab] = useState<"personal" | "documents">("personal");

  const selectedState = Form.useWatch("state", form);
  const selectedDistrict = Form.useWatch("district", form);

  const { provinces, districts, municipalities, loading: divLoading } = useAdminDivisions(
    selectedState,
    selectedDistrict
  );

  const [owners, setOwners] = useState<NormalizedVehicleOwner[]>([]);
  const [ownersLoading, setOwnersLoading] = useState(false);

  const [licenseExpiry, setLicenseExpiry] = useState<string | null>(null);
  const [licenseFiles, setLicenseFiles] = useState<UploadFile[]>([]);
  const [citizenshipFrontFiles, setCitizenshipFrontFiles] = useState<UploadFile[]>([]);
  const [citizenshipBackFiles, setCitizenshipBackFiles] = useState<UploadFile[]>([]);

  const [initialContact, setInitialContact] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!canAccess) return;
    let active = true;

    const load = async () => {
      setLoading(isEdit);
      if (!voUser) setOwnersLoading(true);
      try {
        const [ownersRes, driverRes] = await Promise.all([
          !voUser
            ? bffProxy<unknown>("auth/vehicle-owners/v2")
            : Promise.resolve(null),
          isEdit ? bffProxy<unknown>(`users/driver/${driverId}`) : Promise.resolve(null),
        ]);

        if (!active) return;

        if (ownersRes?.success && ownersRes.data) {
          setOwners(
            unwrapList<unknown>(ownersRes.data, ["vehicleOwners", "data", "items"]).map(
              normalizeVehicleOwner
            )
          );
        } else if (!voUser) {
          const fallbackOwners = await bffProxy<unknown>("auth/vehicle-owners", {
            query: { page: 1, limit: 100 },
          });
          if (active && fallbackOwners.success && fallbackOwners.data) {
            setOwners(
              unwrapList<unknown>(fallbackOwners.data, ["vehicleOwners", "data", "items"]).map(
                normalizeVehicleOwner
              )
            );
          }
        }

        if (driverRes?.success && driverRes.data) {
          const d = normalizeDriver(driverRes.data);
          setInitialContact(d.contactNumber ?? "");
          form.setFieldsValue({
            firstName: d.firstName,
            middleName: d.middleName ?? "",
            lastName: d.lastName,
            contactNumber: d.contactNumber,
            vehicleOwnerId: d.vehicleOwnerId,
            state: d.userAddress?.state,
            district: d.userAddress?.district,
            localLevel: d.userAddress?.localLevel,
            streetAddress: d.userAddress?.streetAddress ?? "",
            licenseNumber: d.licenseNumber,
            citizenshipNumber: d.citizenshipNumber ?? "",
          });
          setLicenseExpiry(d.licenseExpiry ?? null);
        }
      } finally {
        if (active) {
          setLoading(false);
          setOwnersLoading(false);
        }
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [canAccess, isEdit, driverId, voUser, form]);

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

  const handleNext = async () => {
    try {
      await form.validateFields([
        "firstName",
        "lastName",
        "contactNumber",
        ...(!voUser ? ["vehicleOwnerId"] : []),
        "state",
        "district",
        "localLevel",
      ]);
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
      if (!licenseExpiry) {
        message.error("Please select license expiry date.");
        return;
      }
      setSubmitting(true);
      if (!isEdit) {
        const contactOk = await checkUniqueContact(String(vals.contactNumber ?? ""));
        if (!contactOk) {
          setActiveTab("personal");
          message.error("This contact number is already registered to an active account.");
          return;
        }
      }
      const body = {
        firstName: vals.firstName.trim(),
        middleName: vals.middleName?.trim() || "",
        lastName: vals.lastName.trim(),
        contactNumber: vals.contactNumber.trim(),
        userAddress: {
          state: vals.state,
          district: vals.district,
          localLevel: vals.localLevel,
          streetAddress: vals.streetAddress || "",
        },
        citizenshipNumber: vals.citizenshipNumber || undefined,
        citizenshipFront: extractMediaId(citizenshipFrontFiles),
        citizenshipBack: extractMediaId(citizenshipBackFiles),
        licenseNumber: vals.licenseNumber.trim(),
        licenseExpiryDate: licenseExpiry,
        licenseImage: extractMediaId(licenseFiles),
        ...(!voUser ? { vehicleOwnerId: vals.vehicleOwnerId } : {}),
      };

      const res = isEdit
        ? await bffProxy(`users/driver/${driverId}`, {
            method: "PUT",
            body,
          })
        : await bffProxy("users/driver", {
            method: "POST",
            body,
          });

      if (res.success) {
        message.success(
          isEdit ? "Driver edited successfully." : "Driver created and invitation sent."
        );
        router.push("/driver");
      } else {
        const formatted = formatUserSaveError(res.error?.message, "Failed to save driver.");
        if (formatted.field) {
          form.setFields([{ name: formatted.field, errors: [formatted.message] }]);
          if (formatted.field === "contactNumber") setActiveTab("personal");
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
        subtitle={`You do not have permission (${isEdit ? "driver:update" : "driver:create"}) to ${
          isEdit ? "edit" : "create"
        } drivers.`}
      />
    );
  }

  return (
    <div>
      <PageHeader
        title={isEdit ? "Edit Driver" : "Create Driver"}
        subtitle="Provide personal details, address, and driver license / citizenship documents"
        showBack
        backHref="/driver"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Drivers", href: "/driver" },
          { title: isEdit ? "Edit" : "Create" },
        ]}
      />

      <Spin spinning={loading}>
        <Card style={{ maxWidth: 920, borderRadius: 12 }}>
          <Form form={form} layout="vertical">
            <Tabs
              activeKey={activeTab}
              onChange={(k) => setActiveTab(k as "personal" | "documents")}
              items={[
                {
                  key: "personal",
                  label: "Personal Details",
                  children: (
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
                            rules={[
                              { required: true, message: "Please input your last name!" },
                            ]}
                          >
                            <Input placeholder="Gurung" />
                          </Form.Item>
                        </Col>
                      </Row>

                      <Row gutter={16}>
                        <Col xs={24} md={12}>
                          <Form.Item
                            name="contactNumber"
                            label="Contact Number"
                            rules={[
                              {
                                required: true,
                                message: "Please input your contact number!",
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
                        {!voUser && (
                          <Col xs={24} md={12}>
                            <Form.Item
                              name="vehicleOwnerId"
                              label="Vehicle Owner"
                              rules={[
                                {
                                  required: true,
                                  message: "Please select your vehicle owner!",
                                },
                              ]}
                            >
                              <Select
                                loading={ownersLoading}
                                showSearch
                                optionFilterProp="label"
                                placeholder="Select vehicle owner"
                                options={owners.map((o) => ({
                                  label: `${o.companyName || o.fullName} — ${o.contactNumber}`,
                                  value: o.vehicleOwnerId,
                                }))}
                              />
                            </Form.Item>
                          </Col>
                        )}
                      </Row>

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
                          <Form.Item
                            name="localLevel"
                            label="Local Level"
                            rules={[
                              {
                                required: true,
                                message: "Please enter your local level address!",
                              },
                            ]}
                          >
                            <Select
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
                    </>
                  ),
                },
                {
                  key: "documents",
                  label: "Documents",
                  children: (
                    <>
                      <Typography.Title level={5} style={{ marginBottom: 12 }}>
                        Documents
                      </Typography.Title>
                      <Row gutter={16}>
                        <Col xs={24} md={12}>
                          <Form.Item
                            name="licenseNumber"
                            label="License Number"
                            rules={[
                              {
                                required: true,
                                message: "Please input your license number!",
                              },
                            ]}
                          >
                            <Input placeholder="03-04-00981234" />
                          </Form.Item>
                        </Col>
                        <Col xs={24} md={12}>
                          <Form.Item label="Expiry Date" required>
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
                      </Row>

                      <Row gutter={[16, 16]}>
                        <Col xs={24} md={8}>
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
                        <Col xs={24} md={8}>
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
                        <Col xs={24} md={8}>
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
                      </Row>
                    </>
                  ),
                },
              ]}
            />

            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
              <Space>
                <Button onClick={() => router.push("/driver")}>Cancel</Button>
                {activeTab === "documents" && (
                  <Button onClick={() => setActiveTab("personal")}>Go Back</Button>
                )}
                {activeTab === "personal" ? (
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

export default DriverFormView;
