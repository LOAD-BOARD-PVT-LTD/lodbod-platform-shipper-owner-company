"use client";

import React, { useState } from "react";
import { Alert, Button, Form, Input, Typography } from "antd";
import { ArrowLeftOutlined, UserOutlined } from "@ant-design/icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { color } from "@/core/theme/tokens";
import { bffProxy } from "@/features/shared/utils/bffClient";
import { validateUsernameValue } from "../utils/validation";
import AuthSplitLayout from "./AuthSplitLayout";
import { appMessage as message } from "@/core/theme/feedback";

export function ForgotPasswordView() {
  const router = useRouter();
  const [form] = Form.useForm<{ username: string }>();
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSendCode = async (values: { username: string }) => {
    setLoading(true);
    setErrorMsg(null);
    const username = values.username.trim();
    try {
      const res = await bffProxy("auth/send-code", {
        method: "POST",
        body: { username, forgotPassword: true },
      });

      if (!res.success) {
        const msg = res.error?.message || "Username not registered. Please verify.";
        setErrorMsg(msg);
        message.error(msg);
        return;
      }

      message.success("Verification code sent!");
      router.push(`/verifyUsername?username=${encodeURIComponent(username)}`);
    } catch {
      setErrorMsg("Unable to send verification code. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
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
          Enter your registered email or mobile number to receive a verification code.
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
        onFinish={(vals) => void handleSendCode(vals)}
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
            placeholder="Enter email or mobile number"
            onChange={() => setErrorMsg(null)}
          />
        </Form.Item>

        <Form.Item style={{ marginBottom: 0 }}>
          <Button
            type="primary"
            htmlType="submit"
            size="large"
            block
            loading={loading}
            style={{ height: 44, fontWeight: 600 }}
          >
            Next
          </Button>
        </Form.Item>
      </Form>
    </AuthSplitLayout>
  );
}

export default ForgotPasswordView;
