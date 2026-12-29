"use client";

import React, { useState } from "react";
import { Alert, Button, Checkbox, Form, Input, Modal, Typography } from "antd";
import { ArrowLeftOutlined, CheckCircleFilled, LockOutlined } from "@ant-design/icons";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { color } from "@/core/theme/tokens";
import { appMessage as message } from "@/core/theme/feedback";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { validatePasswordStrength } from "../utils/validation";
import AuthSplitLayout from "./AuthSplitLayout";

export function SetPasswordView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const usernameParam = searchParams.get("username") || "";

  const [form] = Form.useForm<{
    username?: string;
    password: string;
    confirmPassword: string;
  }>();

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [termsOpen, setTermsOpen] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [termsSubmitting, setTermsSubmitting] = useState(false);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [activeUsername, setActiveUsername] = useState(usernameParam);

  const handleSetPassword = async (values: {
    username?: string;
    password: string;
  }) => {
    setLoading(true);
    setErrorMsg(null);
    const resolvedUser = (values.username || usernameParam).trim();
    setActiveUsername(resolvedUser);

    try {
      const res = await bffProxy("auth/password", {
        method: "POST",
        body: {
          password: values.password,
          username: resolvedUser || undefined,
        },
      });

      if (!res.success) {
        setErrorMsg(res.error?.message || "Failed to set password.");
        return;
      }

      setTermsOpen(true);
    } catch {
      setErrorMsg("Unable to set password. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleAgreeTerms = async () => {
    setTermsSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await bffProxy("auth/agree-terms", {
        method: "POST",
        body: { username: activeUsername || undefined, agreed: true },
      });
      if (!res.success) {
        const msg = res.error?.message || "Failed to accept Terms & Conditions.";
        setErrorMsg(msg);
        message.error(msg);
        return;
      }
      setTermsOpen(false);
      setWelcomeOpen(true);
    } finally {
      setTermsSubmitting(false);
    }
  };

  return (
    <>
      <AuthSplitLayout>
        <div style={{ marginBottom: 24 }}>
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
            Set Password
          </Typography.Title>
          <Typography.Text style={{ color: color.TEXT, fontSize: 14 }}>
            Set a new password to activate your LODBOD account.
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
          initialValues={{ username: usernameParam }}
          onValuesChange={() => setErrorMsg(null)}
          onFinish={(vals) => void handleSetPassword(vals)}
          requiredMark={false}
        >
          {!usernameParam && (
            <Form.Item
              name="username"
              label={<span style={{ fontWeight: 600 }}>Username</span>}
              rules={[{ required: true, message: "Please enter your username" }]}
            >
              <Input size="large" placeholder="Email or mobile number" />
            </Form.Item>
          )}

          <Form.Item
            name="password"
            label={<span style={{ fontWeight: 600 }}>Password</span>}
            rules={[
              {
                validator: async (_, val: string) => {
                  const err = validatePasswordStrength(val);
                  if (err) throw new Error(err);
                },
              },
            ]}
          >
            <Input.Password
              size="large"
              prefix={<LockOutlined style={{ color: color.LIGHT_GRAY }} />}
              placeholder="Enter password"
            />
          </Form.Item>

          <Form.Item
            name="confirmPassword"
            label={<span style={{ fontWeight: 600 }}>Confirm Password</span>}
            dependencies={["password"]}
            rules={[
              { required: true, message: "Please confirm your password!" },
              ({ getFieldValue }) => ({
                validator(_, value) {
                  if (!value || getFieldValue("password") === value) {
                    return Promise.resolve();
                  }
                  return Promise.reject(new Error("Passwords do not match."));
                },
              }),
            ]}
          >
            <Input.Password
              size="large"
              prefix={<LockOutlined style={{ color: color.LIGHT_GRAY }} />}
              placeholder="Confirm password"
            />
          </Form.Item>

          <Form.Item style={{ marginBottom: 12 }}>
            <Button
              type="primary"
              htmlType="submit"
              size="large"
              block
              loading={loading}
              style={{ height: 44, fontWeight: 600 }}
            >
              Confirm
            </Button>
          </Form.Item>
        </Form>

        <div style={{ textAlign: "center" }}>
          <Link href="/login" style={{ color: color.PRIMARY, fontWeight: 600 }}>
            Back to Sign In
          </Link>
        </div>
      </AuthSplitLayout>

      <Modal
        open={termsOpen}
        title="Terms & Conditions"
        onCancel={() => setTermsOpen(false)}
        width={680}
        footer={[
          <Button key="cancel" onClick={() => setTermsOpen(false)}>
            Cancel
          </Button>,
          <Button
            key="agree"
            type="primary"
            disabled={!termsAccepted}
            loading={termsSubmitting}
            onClick={() => void handleAgreeTerms()}
          >
            Agree & Continue
          </Button>,
        ]}
        centered
      >
        <div
          style={{
            maxHeight: 320,
            overflowY: "auto",
            padding: 12,
            backgroundColor: color.LIGHT,
            borderRadius: 8,
            marginBottom: 12,
            fontSize: 13,
            lineHeight: 1.6,
            color: color.TEXT_COLOR,
          }}
        >
          <p>
            Welcome to Load Board Private Limited (&ldquo;LODBOD&rdquo;). By accessing or
            using our digital freight marketplace, bidding engine, and GPS tracking
            services, you agree to provide accurate shipment, vehicle, and KYC information,
            honor accepted bids as binding transport agreements, and comply with all
            applicable Nepal transport and tax regulations.
          </p>
          <p>
            Service fees, subscription plans, and cancellation thresholds (including
            temporary or permanent blocks after repeated order cancellations) apply as
            described in LODBOD platform policies.
          </p>
        </div>
        <Checkbox
          checked={termsAccepted}
          onChange={(e) => setTermsAccepted(e.target.checked)}
        >
          I have read and agree to the LODBOD Terms &amp; Conditions and{" "}
          <Link href="/privacy-policy" target="_blank" style={{ color: color.PRIMARY }}>
            Privacy Policy
          </Link>
          .
        </Checkbox>
      </Modal>

      <Modal
        open={welcomeOpen}
        onCancel={() => {
          setWelcomeOpen(false);
          router.push("/login");
        }}
        footer={
          <Button
            type="primary"
            size="large"
            block
            onClick={() => {
              setWelcomeOpen(false);
              router.push("/login");
            }}
          >
            Continue to Login
          </Button>
        }
        centered
      >
        <div style={{ textAlign: "center", padding: "16px 8px" }}>
          <CheckCircleFilled
            style={{ fontSize: 54, color: color.SUCCESS, marginBottom: 12 }}
          />
          <Typography.Title level={4} style={{ marginBottom: 8 }}>
            Welcome to LODBOD!
          </Typography.Title>
          <Typography.Paragraph style={{ color: color.TEXT, margin: 0 }}>
            Your password has been configured successfully. Sign in to complete your
            onboarding profile and start managing shipments.
          </Typography.Paragraph>
        </div>
      </Modal>
    </>
  );
}

export default SetPasswordView;
