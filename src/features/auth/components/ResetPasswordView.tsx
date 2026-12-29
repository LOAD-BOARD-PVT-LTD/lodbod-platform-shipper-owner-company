"use client";

import React, { useState } from "react";
import { Alert, Button, Form, Input, Modal, Typography } from "antd";
import { ArrowLeftOutlined, CheckCircleFilled, LockOutlined } from "@ant-design/icons";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { color } from "@/core/theme/tokens";
import { appMessage as message } from "@/core/theme/feedback";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { validatePasswordStrength } from "../utils/validation";
import AuthSplitLayout from "./AuthSplitLayout";

export function ResetPasswordView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const usernameParam = searchParams.get("username") || "";
  const tokenParam = searchParams.get("token") || "";

  const [form] = Form.useForm<{
    username?: string;
    password: string;
    confirmPassword: string;
  }>();
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successOpen, setSuccessOpen] = useState(false);

  const handleReset = async (values: {
    username?: string;
    password: string;
    confirmPassword: string;
  }) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const resolvedUsername = (values.username || usernameParam).trim();
      const bodyPayload: {
        password: string;
        username?: string;
        token?: string;
      } = {
        password: values.password,
      };
      if (resolvedUsername) bodyPayload.username = resolvedUsername;
      if (tokenParam) bodyPayload.token = tokenParam;

      const res = await bffProxy("auth/reset-password", {
        method: "POST",
        body: bodyPayload,
      });

      if (!res.success) {
        const msg = res.error?.message || "Failed to reset password.";
        setErrorMsg(msg);
        message.error(msg);
        return;
      }

      setSuccessOpen(true);
    } catch {
      setErrorMsg("Unable to reset password. Please try again.");
    } finally {
      setLoading(false);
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
            Password Reset
          </Typography.Title>
          <Typography.Text style={{ color: color.TEXT, fontSize: 14 }}>
            Create a strong new password for your LODBOD account.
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
          onFinish={(vals) => void handleReset(vals)}
          requiredMark={false}
        >
          {!usernameParam && (
            <Form.Item
              name="username"
              label={<span style={{ fontWeight: 600 }}>Account Username</span>}
              rules={[{ required: true, message: "Please input your username" }]}
            >
              <Input size="large" placeholder="Email or mobile number" />
            </Form.Item>
          )}

          <Form.Item
            name="password"
            label={<span style={{ fontWeight: 600 }}>New Password</span>}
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
              placeholder="Enter new password"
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
              placeholder="Re-enter new password"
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
        open={successOpen}
        onCancel={() => {
          setSuccessOpen(false);
          router.push("/login");
        }}
        footer={
          <Button
            type="primary"
            size="large"
            block
            onClick={() => {
              setSuccessOpen(false);
              router.push("/login");
            }}
          >
            Login
          </Button>
        }
        centered
      >
        <div style={{ textAlign: "center", padding: "16px 8px" }}>
          <CheckCircleFilled
            style={{ fontSize: 54, color: color.SUCCESS, marginBottom: 12 }}
          />
          <Typography.Title level={4} style={{ marginBottom: 8 }}>
            Password Changed Successfully
          </Typography.Title>
          <Typography.Paragraph style={{ color: color.TEXT, margin: 0 }}>
            Your password has been updated. You can now log in with your new password.
          </Typography.Paragraph>
        </div>
      </Modal>
    </>
  );
}

export default ResetPasswordView;
