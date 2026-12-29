"use client";

import React, { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Form,
  Input,
  Modal,
  Space,
  Typography,
} from "antd";
import { ArrowLeftOutlined, CheckCircleFilled } from "@ant-design/icons";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { getPrimaryRoleCode } from "@/core/auth/rbac";
import type { UserProfile, VerifyOtpRequest } from "@/core/contracts/auth";
import { color } from "@/core/theme/tokens";
import { bffFetch, bffProxy } from "@/features/shared/utils/bffClient";
import AuthSplitLayout from "./AuthSplitLayout";
import { appMessage as message } from "@/core/theme/feedback";

export type VerifyMode = "email" | "number" | "username";

export interface VerifyOtpViewProps {
  mode: VerifyMode;
}

export function VerifyOtpView({ mode }: VerifyOtpViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const paramHashValue = searchParams.get("hashValue") || "";
  const paramUsername =
    searchParams.get("username") || paramHashValue || "";
  const methodParam = searchParams.get("method") || "";
  const fromLogin = searchParams.get("fromLogin") === "1";

  const [form] = Form.useForm<{ username: string; otp: string }>();
  const [countdown, setCountdown] = useState(60);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successOpen, setSuccessOpen] = useState(false);
  const [verifiedProfile, setVerifiedProfile] = useState<UserProfile | null>(null);

  useEffect(() => {
    if (paramUsername) {
      form.setFieldsValue({ username: paramUsername });
    }
  }, [paramUsername, form]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setInterval(() => setCountdown((c) => c - 1), 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  const title =
    mode === "email"
      ? "Verify Email"
      : mode === "username"
      ? "Verify Username"
      : "Enter Your OTP";

  const subtitle =
    mode === "email"
      ? "OTP code has been sent to your email."
      : mode === "username"
      ? "OTP code has been sent to your registered email or mobile number."
      : "OTP code has been sent to your mobile number.";

  const handleVerify = async (values: { username?: string; otp: string }) => {
    const targetUsername = (values.username || paramUsername).trim();
    if (!targetUsername) {
      setErrorMsg("Please enter your email or mobile number.");
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      if (mode === "email") {
        const res = await bffProxy<{ verified?: boolean }>(
          "auth/verify-email",
          {
            method: "POST",
            body: {
              hashValue: targetUsername,
              verificationCode: values.otp.trim(),
            },
          }
        );
        if (!res.success) {
          setErrorMsg(res.error?.message || "Verification failed. Please try again.");
          return;
        }
        setSuccessOpen(true);
        return;
      }

      const purpose: VerifyOtpRequest["purpose"] =
        mode === "username"
          ? "FORGOT_PASSWORD"
          : fromLogin || methodParam === "OTP"
          ? "LOGIN"
          : "REGISTER";

      const res = await bffFetch<
        { profile: UserProfile | null; resetToken?: string },
        VerifyOtpRequest
      >(
        "/api/bff/auth/verify-otp",
        {
          method: "POST",
          body: {
            username: targetUsername,
            otp: values.otp.trim(),
            purpose,
          },
        }
      );

      if (!res.success) {
        const msg = res.error?.message || "Invalid verification code.";
        setErrorMsg(msg);
        message.error(msg);
        return;
      }

      if (mode === "username") {
        message.success("OTP verified! Please set your new password.");
        const resetToken = res.data?.resetToken || values.otp.trim();
        router.push(
          `/resetPassword?username=${encodeURIComponent(targetUsername)}&token=${encodeURIComponent(
            resetToken
          )}`
        );
        return;
      }

      if (methodParam === "PASSWORD") {
        router.push(
          `/setPassword?username=${encodeURIComponent(targetUsername)}&method=PASSWORD`
        );
        return;
      }

      setVerifiedProfile(res.data?.profile ?? null);

      if (fromLogin && res.data?.profile) {
        const profile = res.data.profile;
        const role = getPrimaryRoleCode(profile);
        if (!profile.user.isAdditionalInfoSkipped && profile.user.address === null) {
          if (role === "VEHICLE_OWNER") {
            router.replace("/additional-information-vehicle-owner");
            return;
          }
          if (role === "SHIPPER") {
            router.replace("/additional-information");
            return;
          }
        }
        router.replace("/");
        router.refresh();
        return;
      }

      setSuccessOpen(true);
    } catch {
      setErrorMsg("Verification failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    const targetUsername = (form.getFieldValue("username") || paramUsername).trim();
    if (!targetUsername) {
      message.warning("Please enter your username first.");
      return;
    }
    setResending(true);
    try {
      const resendBody =
        mode === "email" && paramHashValue && !searchParams.get("username")
          ? { hashValue: paramHashValue }
          : { username: targetUsername };
      const res = await bffProxy("auth/send-code", {
        method: "POST",
        body: resendBody,
      });
      if (res.success) {
        message.success("OTP resent successfully. Please check your device.");
        setCountdown(60);
      } else {
        message.error(res.error?.message || "Failed to resend OTP.");
      }
    } finally {
      setResending(false);
    }
  };

  const handleContinueAfterSuccess = () => {
    setSuccessOpen(false);
    const targetUsername = (form.getFieldValue("username") || paramUsername).trim();
    if (mode === "email") {
      router.push(
        targetUsername
          ? `/verifyNumber?username=${encodeURIComponent(targetUsername)}`
          : "/verifyNumber"
      );
      return;
    }

    const role = getPrimaryRoleCode(verifiedProfile);
    if (role === "VEHICLE_OWNER") {
      router.push("/additional-information-vehicle-owner");
      return;
    }
    router.push(
      targetUsername
        ? `/setPassword?username=${encodeURIComponent(targetUsername)}`
        : "/setPassword"
    );
  };

  return (
    <>
      <AuthSplitLayout>
        <div style={{ marginBottom: 20 }}>
          <Link
            href="/login"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              color: color.TEXT,
              fontSize: 13,
              marginBottom: 12,
            }}
          >
            <ArrowLeftOutlined /> Back to Login
          </Link>
          <Typography.Title
            level={2}
            style={{ margin: 0, color: color.TEXT_COLOR, fontWeight: 700 }}
          >
            {title}
          </Typography.Title>
          <Typography.Text style={{ color: color.TEXT, fontSize: 14 }}>
            {subtitle}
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

        <Form
          form={form}
          layout="vertical"
          onValuesChange={() => setErrorMsg(null)}
          onFinish={(vals) => void handleVerify(vals)}
          requiredMark={false}
        >
          <Form.Item
            name="username"
            label={
              <span style={{ fontWeight: 600 }}>
                {mode === "email"
                  ? "Email / Verification Reference"
                  : mode === "number"
                  ? "Mobile Number / Username"
                  : "Username"}
              </span>
            }
            rules={[{ required: true, message: "Please provide your username or contact" }]}
          >
            <Input
              size="large"
              placeholder="Enter email or mobile number"
              disabled={Boolean(paramUsername)}
            />
          </Form.Item>

          <Form.Item
            name="otp"
            label={<span style={{ fontWeight: 600 }}>Verification Code (OTP)</span>}
            rules={[
              { required: true, message: "Please enter the verification code!" },
              { min: 4, message: "Code must be at least 4 characters" },
            ]}
          >
            <Input.OTP length={6} size="large" />
          </Form.Item>

          <Form.Item style={{ marginBottom: 16 }}>
            <Button
              type="primary"
              htmlType="submit"
              size="large"
              block
              loading={loading}
              style={{ height: 44, fontWeight: 600 }}
            >
              Verify
            </Button>
          </Form.Item>
        </Form>

        <div style={{ textAlign: "center" }}>
          <Space>
            <Typography.Text style={{ color: color.TEXT }}>
              Didn&apos;t get verification code?
            </Typography.Text>
            {countdown > 0 ? (
              <Typography.Text strong style={{ color: color.LIGHT_GRAY }}>
                Retry in {countdown}s
              </Typography.Text>
            ) : (
              <Button
                type="link"
                loading={resending}
                onClick={() => void handleResend()}
                style={{ paddingInline: 0, fontWeight: 600 }}
              >
                Resend
              </Button>
            )}
          </Space>
        </div>
      </AuthSplitLayout>

      <Modal
        open={successOpen}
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
            Verification Successful
          </Typography.Title>
          <Typography.Paragraph style={{ color: color.TEXT, margin: 0 }}>
            {mode === "email"
              ? "Your email has been verified. Next, please verify your mobile number."
              : "Your mobile number has been verified successfully."}
          </Typography.Paragraph>
        </div>
      </Modal>
    </>
  );
}

export default VerifyOtpView;
