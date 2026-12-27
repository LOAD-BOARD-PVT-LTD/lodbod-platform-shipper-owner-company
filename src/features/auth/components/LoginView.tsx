"use client";

import React, { useState } from "react";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Divider,
  Form,
  Input,
  Modal,
  Space,
  Tag,
  Typography,
} from "antd";
import {
  ArrowLeftOutlined,
  CustomerServiceOutlined,
  ExclamationCircleFilled,
  LockOutlined,
  UserOutlined,
} from "@ant-design/icons";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { getPrimaryRoleCode, isCustomCreatedRole } from "@/core/auth/rbac";
import type { FederateResponse, UserProfile } from "@/core/contracts/auth";
import { color } from "@/core/theme/tokens";
import { bffFetch } from "@/features/shared/utils/bffClient";
import { formatBlockedUntil, validateUsernameValue } from "../utils/validation";
import AuthSplitLayout from "./AuthSplitLayout";
import { appMessage as message } from "@/core/theme/feedback";

const DEMO_ACCOUNTS = [
  { label: "Platform Admin", email: "admin@lodbod.test" },
  { label: "Shipper", email: "shipper@lodbod.test" },
  { label: "Vehicle Owner", email: "owner@lodbod.test" },
  { label: "Staff", email: "staff@lodbod.test" },
];

export interface LoginViewProps {
  isMockDriver?: boolean;
}

function LoginPasswordForm({
  username,
  initialPassword,
  loading,
  onBack,
  onSubmit,
}: {
  username: string;
  initialPassword?: string;
  loading: boolean;
  onBack: () => void;
  onSubmit: (values: { password: string; rememberMe?: boolean }) => Promise<void>;
}) {
  const [passwordForm] = Form.useForm<{ password: string; rememberMe?: boolean }>();

  React.useEffect(() => {
    if (initialPassword) {
      passwordForm.setFieldsValue({ password: initialPassword });
    }
  }, [initialPassword, passwordForm]);

  return (
    <Form
      form={passwordForm}
      layout="vertical"
      onFinish={(vals) => void onSubmit(vals)}
      requiredMark={false}
    >
      <Card
        size="small"
        style={{
          marginBottom: 16,
          backgroundColor: "#FFF7F3",
          borderColor: "#F9D6C8",
          borderRadius: 8,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <div>
            <div style={{ fontSize: 12, color: color.TEXT }}>Signing in as</div>
            <div style={{ fontWeight: 600, color: color.TEXT_COLOR }}>{username}</div>
          </div>
          <Button type="link" size="small" icon={<ArrowLeftOutlined />} onClick={onBack}>
            Change
          </Button>
        </div>
      </Card>

      <Form.Item
        name="password"
        label={<span style={{ fontWeight: 600 }}>Password</span>}
        rules={[{ required: true, message: "Please input your password!" }]}
      >
        <Input.Password
          size="large"
          prefix={<LockOutlined style={{ color: color.LIGHT_GRAY }} />}
          placeholder="Enter your password"
          autoComplete="current-password"
        />
      </Form.Item>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 16,
        }}
      >
        <Form.Item name="rememberMe" valuePropName="checked" noStyle>
          <Checkbox>Remember me</Checkbox>
        </Form.Item>
        <Link
          href="/forgotPassword"
          style={{ color: color.PRIMARY, fontWeight: 600, fontSize: 13 }}
        >
          Forgot Password?
        </Link>
      </div>

      <Form.Item style={{ marginBottom: 12 }}>
        <Button
          type="primary"
          htmlType="submit"
          size="large"
          block
          loading={loading}
          style={{ height: 44, fontWeight: 600 }}
        >
          Sign In
        </Button>
      </Form.Item>
    </Form>
  );
}

export function LoginView({ isMockDriver = false }: LoginViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next");

  const [usernameForm] = Form.useForm<{ username: string }>();

  const [step, setStep] = useState<"USERNAME" | "PASSWORD">("USERNAME");
  const [federatedUser, setFederatedUser] = useState<FederateResponse | null>(null);
  const [prefillPassword, setPrefillPassword] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [blockModal, setBlockModal] = useState<{
    open: boolean;
    permanent: boolean;
    blockedUntil: string | null;
  }>({ open: false, permanent: false, blockedUntil: null });

  const resolvePostLoginRoute = (profile: UserProfile): string => {
    if (nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")) {
      return nextPath;
    }
    const roleCode = getPrimaryRoleCode(profile);
    const createdRole = isCustomCreatedRole(profile);
    const user = profile.user;

    if (!user.isAdditionalInfoSkipped && user.address === null && roleCode !== "SUPER_ADMIN" && !createdRole) {
      if (roleCode === "VEHICLE_OWNER") {
        return "/additional-information-vehicle-owner";
      }
      if (roleCode === "SHIPPER") {
        return "/additional-information";
      }
    }
    return "/";
  };

  const handleFederate = async (values: { username: string }) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await bffFetch<FederateResponse, { username: string }>(
        "/api/bff/auth/federate",
        {
          method: "POST",
          body: { username: values.username.trim() },
        }
      );

      if (!res.success || !res.data) {
        setErrorMsg(res.error?.message || "Username not registered. Please verify.");
        return;
      }

      const data = res.data;
      const resolvedUsername =
        data.username || data.contactNumber || values.username.trim();
      const normalizedData: FederateResponse = {
        ...data,
        username: resolvedUsername,
      };

      if (normalizedData.cancelledOrders >= 5) {
        setBlockModal({ open: true, permanent: true, blockedUntil: null });
        return;
      }
      if (
        normalizedData.cancelledOrders >= 3 &&
        normalizedData.blockedUntil &&
        new Date(normalizedData.blockedUntil) > new Date()
      ) {
        setBlockModal({
          open: true,
          permanent: false,
          blockedUntil: normalizedData.blockedUntil,
        });
        return;
      }

      if (normalizedData.emailVerified && normalizedData.isVerified === false) {
        message.info("Please verify your contact number first.");
        router.push(
          `/verifyNumber?username=${encodeURIComponent(resolvedUsername)}&method=PASSWORD`
        );
        return;
      }

      if (normalizedData.loginMethod === "OTP") {
        router.push(
          `/verifyNumber?username=${encodeURIComponent(resolvedUsername)}&method=OTP&fromLogin=1`
        );
        return;
      }

      setFederatedUser(normalizedData);
      setStep("PASSWORD");
    } catch {
      setErrorMsg("Unable to verify account right now. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordLogin = async (values: { password: string; rememberMe?: boolean }) => {
    if (!federatedUser) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await bffFetch<
        { profile: UserProfile },
        { username: string; password: string; rememberMe?: boolean }
      >("/api/bff/auth/login", {
        method: "POST",
        body: {
          username: federatedUser.username,
          password: values.password,
          rememberMe: values.rememberMe,
        },
      });

      if (!res.success || !res.data?.profile) {
        const remaining = res.error?.fieldErrors?.remainingAttempt;
        const baseMsg = res.error?.message || "Incorrect password. Please try again.";
        setErrorMsg(
          remaining !== undefined ? `${baseMsg} (Attempts left: ${remaining})` : baseMsg
        );
        return;
      }

      message.success("Welcome back to LODBOD!");
      const destination = resolvePostLoginRoute(res.data.profile);
      router.replace(destination);
      router.refresh();
    } catch {
      setErrorMsg("Sign in failed. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleQuickFillDemo = (email: string) => {
    usernameForm.setFieldsValue({ username: email });
    setErrorMsg(null);
    if (step === "PASSWORD") {
      setStep("USERNAME");
      setFederatedUser(null);
    }
  };

  return (
    <>
      <AuthSplitLayout>
        <div style={{ marginBottom: 24 }}>
          <Typography.Title
            level={2}
            style={{ margin: 0, color: color.TEXT_COLOR, fontWeight: 700 }}
          >
            Login
          </Typography.Title>
          <Typography.Text style={{ color: color.TEXT, fontSize: 14 }}>
            Please enter your details to continue.
          </Typography.Text>
        </div>

        {errorMsg && (
          <Alert
            type="error"
            showIcon
            message={errorMsg}
            style={{ marginBottom: 16, borderRadius: 8 }}
          />
        )}

        <div style={step === "USERNAME" ? undefined : { display: "none" }}>
          <Form
            form={usernameForm}
            layout="vertical"
            onFinish={(vals) => void handleFederate(vals)}
            requiredMark={false}
          >
            <Form.Item
              name="username"
              label={<span style={{ fontWeight: 600 }}>Username</span>}
              rules={[
                {
                  validator: async (_, val: string) => {
                    const err = validateUsernameValue(val);
                    if (err) throw new Error(err);
                  },
                },
              ]}
            >
              <Input
                size="large"
                prefix={<UserOutlined style={{ color: color.LIGHT_GRAY }} />}
                placeholder="Email or 10-digit mobile number"
                onChange={() => setErrorMsg(null)}
                autoComplete="username"
              />
            </Form.Item>

            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 16 }}>
              <Link
                href="/forgotPassword"
                style={{ color: color.PRIMARY, fontWeight: 600, fontSize: 13 }}
              >
                Forgot Password?
              </Link>
            </div>

            <Form.Item style={{ marginBottom: 12 }}>
              <Button
                type="primary"
                htmlType="submit"
                size="large"
                block
                loading={loading}
                style={{ height: 44, fontWeight: 600 }}
              >
                Continue
              </Button>
            </Form.Item>
          </Form>
        </div>
        {step === "PASSWORD" && (
          <LoginPasswordForm
            username={federatedUser?.username ?? ""}
            initialPassword={prefillPassword}
            loading={loading}
            onBack={() => {
              setStep("USERNAME");
              setFederatedUser(null);
              setErrorMsg(null);
            }}
            onSubmit={handlePasswordLogin}
          />
        )}

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            marginBottom: 16,
          }}
        >
          <CustomerServiceOutlined style={{ fontSize: 15, color: color.PRIMARY }} />
          <Typography.Text style={{ fontSize: 12, color: color.TEXT }}>
            Customer Support +977 9766388646
          </Typography.Text>
        </div>

        {isMockDriver && (
          <Card
            size="small"
            style={{
              marginBottom: 16,
              backgroundColor: color.LIGHT,
              borderColor: color.BORDER_GREY,
              borderRadius: 8,
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 600, color: color.TEXT, marginBottom: 6 }}>
              LOCAL MOCK DEMO CREDENTIALS (Password: <code>Password123!</code>)
            </div>
            <Space size={[6, 6]} wrap>
              {DEMO_ACCOUNTS.map((acct) => (
                <Tag
                  key={acct.email}
                  color="orange"
                  style={{ cursor: "pointer", marginInlineEnd: 0 }}
                  onClick={() => {
                    handleQuickFillDemo(acct.email);
                    setPrefillPassword("Password123!");
                  }}
                >
                  {acct.label}: {acct.email}
                </Tag>
              ))}
            </Space>
          </Card>
        )}

        <Divider style={{ margin: "16px 0" }}>
          <Typography.Text style={{ fontSize: 12, color: color.LIGHT_GRAY }}>
            Don&apos;t have an account?
          </Typography.Text>
        </Divider>

        <Space direction="vertical" style={{ width: "100%" }} size={8}>
          <Link href="/register?userType=shipper" style={{ display: "block" }}>
            <Button block size="large" style={{ borderColor: color.PRIMARY, color: color.PRIMARY, fontWeight: 600 }}>
              Register as Shipper
            </Button>
          </Link>
          <Link href="/register?userType=vehicle-owner" style={{ display: "block" }}>
            <Button block size="large" style={{ fontWeight: 600 }}>
              Register as Vehicle Owner
            </Button>
          </Link>
        </Space>
      </AuthSplitLayout>

      <Modal
        open={blockModal.open}
        onCancel={() => setBlockModal({ open: false, permanent: false, blockedUntil: null })}
        width={540}
        footer={
          <Button
            type="primary"
            size="large"
            onClick={() => setBlockModal({ open: false, permanent: false, blockedUntil: null })}
          >
            Done
          </Button>
        }
        centered
      >
        <div style={{ textAlign: "center", padding: "12px 0" }}>
          <ExclamationCircleFilled style={{ fontSize: 56, color: color.DANGER, marginBottom: 16 }} />
          <Typography.Title level={4} style={{ color: color.PRIMARY, marginBottom: 12 }}>
            {blockModal.permanent
              ? "Your account has been permanently blocked due to excessive order cancellations."
              : "Your account has been temporarily blocked due to excessive order cancellations."}
          </Typography.Title>
          {blockModal.permanent ? (
            <Typography.Paragraph style={{ color: color.TEXT }}>
              For any other support, please contact our support team.
            </Typography.Paragraph>
          ) : (
            <Typography.Paragraph style={{ color: color.TEXT }}>
              You will be able to access your account after{" "}
              <Tag color="red" style={{ fontWeight: 700 }}>
                {formatBlockedUntil(blockModal.blockedUntil)}
              </Tag>
              . If you have any questions, please contact our support team.
            </Typography.Paragraph>
          )}
          <Card
            size="small"
            style={{
              textAlign: "left",
              marginTop: 12,
              backgroundColor: color.LIGHT,
              borderRadius: 8,
            }}
          >
            <div>
              <strong>Email:</strong>{" "}
              <a href="mailto:support@lodbod.com" style={{ color: color.PRIMARY }}>
                support@lodbod.com
              </a>
            </div>
            <div>
              <strong>Phone:</strong>{" "}
              <a href="tel:+9779766388646" style={{ color: color.PRIMARY }}>
                +977 9766388646
              </a>
            </div>
            <div>
              <strong>Address:</strong> Bhanimandal-03, Lalitpur, Nepal
            </div>
          </Card>
        </div>
      </Modal>
    </>
  );
}

export default LoginView;
