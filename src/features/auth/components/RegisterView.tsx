"use client";

import React, { useState } from "react";
import {
  Alert,
  Button,
  Col,
  Form,
  Input,
  Modal,
  Row,
  Select,
  Tabs,
  Typography,
} from "antd";
import { CheckCircleFilled } from "@ant-design/icons";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { color } from "@/core/theme/tokens";
import { appMessage as message } from "@/core/theme/feedback";
import { bffProxy } from "@/features/shared/utils/bffClient";
import {
  validateEmailValue,
  validateFirstNameValue,
  validateLastNameValue,
  validateMiddleNameValue,
  validateMobileValue,
} from "../utils/validation";
import AuthSplitLayout from "./AuthSplitLayout";

type RegistrationRole = "shipper" | "vehicle-owner";
type CategoryType = "INDIVIDUAL" | "COMPANY";

interface RegisterFormValues {
  category: CategoryType;
  companyName?: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  email?: string;
  contactNumber: string;
  designation?: string;
}

export function RegisterView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawUserType = searchParams.get("userType");

  const roleFromUrl: RegistrationRole | null =
    rawUserType === "vehicle-owner" || rawUserType === "shipper"
      ? rawUserType
      : null;

  const [localRole, setLocalRole] = useState<RegistrationRole>(
    roleFromUrl ?? "shipper"
  );
  const role: RegistrationRole = roleFromUrl ?? localRole;
  const [category, setCategory] = useState<CategoryType>("INDIVIDUAL");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successModal, setSuccessModal] = useState<{
    open: boolean;
    username: string;
    role: RegistrationRole;
  }>({ open: false, username: "", role: "shipper" });

  const [form] = Form.useForm<RegisterFormValues>();

  const handleRoleSwitch = (nextRole: string) => {
    const typed = nextRole === "vehicle-owner" ? "vehicle-owner" : "shipper";
    setLocalRole(typed);
    setErrorMsg(null);
    if (typed === "vehicle-owner" && category === "COMPANY") {
      form.setFieldValue("email", undefined);
    }
    router.replace(`/register?userType=${typed}`);
  };

  const handleCategoryChange = (val: CategoryType) => {
    setCategory(val);
    setErrorMsg(null);
    if (role === "vehicle-owner" && val === "COMPANY") {
      form.setFieldValue("email", undefined);
    }
  };

  const handleSubmit = async (values: RegisterFormValues) => {
    setLoading(true);
    setErrorMsg(null);

    const endpoint =
      role === "shipper" ? "auth/shipper-signup" : "auth/vehicle-owner-signup";

    const cleanEmail =
      role === "vehicle-owner" && category === "COMPANY"
        ? undefined
        : values.email?.trim() || undefined;

    const cleanContact = values.contactNumber.trim().replace(/[\s-]/g, "");

    const payload =
      role === "shipper"
        ? {
            firstName: values.firstName.trim(),
            middleName: values.middleName?.trim() || undefined,
            lastName: values.lastName.trim(),
            email: cleanEmail,
            contactNumber: cleanContact,
            shipperType: "GUEST",
            shipperCategory: category,
            ...(category === "COMPANY"
              ? {
                  designation: values.designation?.trim() || undefined,
                  company: {
                    companyName: values.companyName?.trim(),
                    companyContactNumber: cleanContact,
                    email: cleanEmail,
                    designation: values.designation?.trim() || undefined,
                  },
                }
              : {}),
          }
        : {
            firstName: values.firstName.trim(),
            middleName: values.middleName?.trim() || undefined,
            lastName: values.lastName.trim(),
            ...(cleanEmail ? { email: cleanEmail } : {}),
            contactNumber: cleanContact,
            vehicleOwnerCategory: category,
            ...(category === "COMPANY"
              ? {
                  designation: values.designation?.trim() || undefined,
                  company: {
                    companyName: values.companyName?.trim(),
                    companyContactNumber: cleanContact,
                    designation: values.designation?.trim() || undefined,
                  },
                }
              : {}),
          };

    try {
      const res = await bffProxy<{ registered?: boolean; username?: string }>(
        endpoint,
        {
          method: "POST",
          body: payload,
        }
      );

      if (!res.success) {
        const fieldErrors = res.error?.fieldErrors;
        if (fieldErrors && typeof fieldErrors === "object") {
          const validFields = new Set<keyof RegisterFormValues>([
            "category",
            "companyName",
            "firstName",
            "middleName",
            "lastName",
            "email",
            "contactNumber",
            "designation",
          ]);
          const entries = Object.entries(fieldErrors)
            .filter(
              ([name, msg]) =>
                Boolean(msg) && validFields.has(name as keyof RegisterFormValues)
            )
            .map(([name, msg]) => ({
              name: name as keyof RegisterFormValues,
              errors: [String(msg)],
            }));
          if (entries.length > 0) {
            form.setFields(entries);
          }
        }
        const errText =
          res.error?.message || "Registration failed. Please check your details.";
        setErrorMsg(errText);
        message.error(errText);
        return;
      }

      const targetUsername =
        res.data?.username ||
        (role === "shipper"
          ? cleanEmail || cleanContact
          : cleanContact);

      setSuccessModal({
        open: true,
        username: targetUsername,
        role,
      });
    } catch {
      setErrorMsg("Unable to complete registration. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleContinueAfterSuccess = () => {
    setSuccessModal((prev) => ({ ...prev, open: false }));
    if (successModal.role === "shipper") {
      router.push(
        `/verifyEmail?username=${encodeURIComponent(successModal.username)}`
      );
    } else {
      router.push(
        `/verifyNumber?username=${encodeURIComponent(successModal.username)}`
      );
    }
  };

  return (
    <>
      <AuthSplitLayout maxWidth={520}>
        <div style={{ marginBottom: 16 }}>
          <Typography.Title
            level={2}
            style={{ margin: 0, color: color.TEXT_COLOR, fontWeight: 700 }}
          >
            Register
          </Typography.Title>
          <Typography.Text style={{ color: color.TEXT, fontSize: 14 }}>
            {role === "shipper"
              ? "Register as a shipper with your details below."
              : "Register as a vehicle owner with your details below."}
          </Typography.Text>
        </div>

        <Tabs
          activeKey={role}
          onChange={handleRoleSwitch}
          items={[
            { key: "shipper", label: "Shipper" },
            { key: "vehicle-owner", label: "Vehicle Owner" },
          ]}
          style={{ marginBottom: 12 }}
        />

        {errorMsg && (
          <Alert
            type="error"
            showIcon
            message={errorMsg}
            style={{ marginBottom: 16, borderRadius: 8 }}
          />
        )}

        <Form
          form={form}
          layout="vertical"
          initialValues={{ category: "INDIVIDUAL" }}
          onValuesChange={() => setErrorMsg(null)}
          onFinish={(vals) => void handleSubmit(vals)}
        >
          <Form.Item
            name="category"
            label={<span style={{ fontWeight: 600 }}>Category</span>}
            rules={[{ required: true, message: "Please select a category" }]}
          >
            <Select
              size="large"
              onChange={handleCategoryChange}
              options={[
                { value: "INDIVIDUAL", label: "Individual" },
                { value: "COMPANY", label: "Company" },
              ]}
            />
          </Form.Item>

          {category === "COMPANY" && (
            <Form.Item
              name="companyName"
              label={<span style={{ fontWeight: 600 }}>Company Name</span>}
              rules={[
                { required: true, message: "Please input your company name!" },
                {
                  pattern: /^[A-Za-z0-9\u0900-\u097F\s!@#$%^&*(),.?":{}|<>~`'/-]+$/,
                  message: "Please enter a valid company name",
                },
              ]}
            >
              <Input size="large" placeholder="Enter company name" />
            </Form.Item>
          )}

          <Row gutter={12}>
            <Col xs={24} sm={8}>
              <Form.Item
                name="firstName"
                label={<span style={{ fontWeight: 600 }}>First Name</span>}
                rules={[
                  { required: true, message: "" },
                  {
                    validator: async (_, val: string) => {
                      const err = validateFirstNameValue(val);
                      if (err) throw new Error(err);
                    },
                  },
                ]}
              >
                <Input size="large" placeholder="First name" />
              </Form.Item>
            </Col>
            <Col xs={24} sm={8}>
              <Form.Item
                name="middleName"
                label={<span style={{ fontWeight: 600 }}>Middle Name</span>}
                rules={[
                  {
                    validator: async (_, val: string) => {
                      const err = validateMiddleNameValue(val);
                      if (err) throw new Error(err);
                    },
                  },
                ]}
              >
                <Input size="large" placeholder="Optional" />
              </Form.Item>
            </Col>
            <Col xs={24} sm={8}>
              <Form.Item
                name="lastName"
                label={<span style={{ fontWeight: 600 }}>Last Name</span>}
                rules={[
                  { required: true, message: "" },
                  {
                    validator: async (_, val: string) => {
                      const err = validateLastNameValue(val);
                      if (err) throw new Error(err);
                    },
                  },
                ]}
              >
                <Input size="large" placeholder="Last name" />
              </Form.Item>
            </Col>
          </Row>

          {(role === "shipper" || category === "INDIVIDUAL") && (
            <Form.Item
              name="email"
              label={
                <span style={{ fontWeight: 600 }}>
                  {category === "COMPANY" ? "Company Email" : "Email"}
                </span>
              }
              rules={[
                { required: role === "shipper", message: "" },
                {
                  validator: async (_, val: string) => {
                    const err = validateEmailValue(val, role === "shipper");
                    if (err) throw new Error(err);
                  },
                },
              ]}
            >
              <Input
                size="large"
                placeholder={
                  role === "shipper" ? "name@company.com" : "Optional (name@example.com)"
                }
              />
            </Form.Item>
          )}

          <Form.Item
            name="contactNumber"
            label={
              <span style={{ fontWeight: 600 }}>
                {category === "COMPANY"
                  ? "Company Contact Number"
                  : "Contact Number"}
              </span>
            }
            rules={[
              { required: true, message: "" },
              {
                validator: async (_, val: string) => {
                  const err = validateMobileValue(val);
                  if (err) throw new Error(err);
                },
              },
            ]}
          >
            <Input size="large" placeholder="98XXXXXXXX" maxLength={14} />
          </Form.Item>

          {category === "COMPANY" && (
            <Form.Item
              name="designation"
              label={<span style={{ fontWeight: 600 }}>Designation</span>}
              rules={[
                {
                  pattern: /^[A-Za-z\s]*$/,
                  message: "Designation can only contain letters and spaces",
                },
              ]}
            >
              <Input size="large" placeholder="e.g., Logistics Manager" />
            </Form.Item>
          )}

          <Form.Item style={{ marginTop: 8, marginBottom: 16 }}>
            <Button
              type="primary"
              htmlType="submit"
              size="large"
              block
              loading={loading}
              style={{ height: 44, fontWeight: 600 }}
            >
              Register
            </Button>
          </Form.Item>
        </Form>

        <div style={{ textAlign: "center" }}>
          <Typography.Text style={{ color: color.TEXT }}>
            Already have an account?{" "}
            <Link href="/login" style={{ color: color.PRIMARY, fontWeight: 600 }}>
              Sign In
            </Link>
          </Typography.Text>
        </div>
      </AuthSplitLayout>

      <Modal
        open={successModal.open}
        onCancel={handleContinueAfterSuccess}
        footer={
          <Button type="primary" size="large" block onClick={handleContinueAfterSuccess}>
            Continue
          </Button>
        }
        centered
      >
        <div style={{ textAlign: "center", padding: "16px 8px" }}>
          <CheckCircleFilled
            style={{ fontSize: 54, color: color.SUCCESS, marginBottom: 12 }}
          />
          <Typography.Title level={4} style={{ marginBottom: 8 }}>
            Account Registered Successfully
          </Typography.Title>
          <Typography.Paragraph style={{ color: color.TEXT, margin: 0 }}>
            {successModal.role === "shipper"
              ? "Please check your email for the verification OTP code."
              : "Please check your phone for further verification."}
          </Typography.Paragraph>
        </div>
      </Modal>
    </>
  );
}

export default RegisterView;
