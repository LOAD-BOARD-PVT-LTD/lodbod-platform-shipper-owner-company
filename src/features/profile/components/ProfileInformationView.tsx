"use client";

import React, { useEffect, useState } from "react";
import {
  Avatar,
  Button,
  Card,
  Col,
  Descriptions,
  Row,
  Skeleton,
  Space,
  Tag,
  Typography,
} from "antd";
import {
  CheckCircleOutlined,
  EditOutlined,
  SafetyCertificateOutlined,
  TrophyOutlined,
  UserOutlined,
} from "@ant-design/icons";
import Link from "next/link";
import { getPrimaryRoleCode } from "@/core/auth/rbac";
import type { UserProfile } from "@/core/contracts/auth";
import { useAppStore } from "@/core/store/useAppStore";
import { color } from "@/core/theme/tokens";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { bffProxy } from "@/features/shared/utils/bffClient";

export function ProfileInformationView() {
  const storeProfile = useAppStore((s) => s.userProfile);
  const setStoreProfile = useAppStore((s) => s.setUserProfile);
  const [loading, setLoading] = useState(!storeProfile);

  useEffect(() => {
    if (storeProfile) return;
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
  }, [storeProfile, setStoreProfile]);

  if (loading || !storeProfile) {
    return <Skeleton active paragraph={{ rows: 8 }} />;
  }

  const user = storeProfile.user;
  const addr = storeProfile.userAddress;
  const roleCode = getPrimaryRoleCode(storeProfile);
  const roleName = user.roles?.[0]?.roleName ?? "Member";
  const fullName = [user.firstName, user.middleName, user.lastName]
    .filter(Boolean)
    .join(" ");

  const onboardingHref =
    roleCode === "VEHICLE_OWNER"
      ? "/additional-information-vehicle-owner"
      : "/additional-information";

  return (
    <div>
      <PageHeader
        title="Profile Information"
        subtitle="Account, company, verification, and address summary"
        breadcrumbs={[{ title: "Dashboard", href: "/" }, { title: "My Profile" }]}
        extra={
          <Space wrap>
            {(roleCode === "SHIPPER" || roleCode === "VEHICLE_OWNER") && (
              <Link href={onboardingHref}>
                <Button>Additional Information</Button>
              </Link>
            )}
            <Link href="/profile">
              <Button type="primary" icon={<EditOutlined />}>
                Edit Profile &amp; Password
              </Button>
            </Link>
          </Space>
        }
      />

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={8}>
          <Card
            style={{ borderRadius: 10, borderColor: color.BORDER_GREY, height: "100%" }}
          >
            <div style={{ textAlign: "center", padding: "12px 0" }}>
              <Avatar
                size={76}
                icon={<UserOutlined />}
                style={{ backgroundColor: color.PRIMARY, marginBottom: 12 }}
              />
              <Typography.Title level={4} style={{ margin: 0 }}>
                {user.company?.companyName || fullName}
              </Typography.Title>
              <Typography.Text style={{ color: color.TEXT }}>{fullName}</Typography.Text>
              <div style={{ marginTop: 12 }}>
                <Space wrap style={{ justifyContent: "center" }}>
                  <Tag color="orange" icon={<SafetyCertificateOutlined />}>
                    {roleName}
                  </Tag>
                  <StatusTag status={user.isApproved ? "APPROVED" : "PENDING"} />
                </Space>
              </div>

              {roleCode === "VEHICLE_OWNER" && (
                <div
                  style={{
                    marginTop: 16,
                    padding: "10px 14px",
                    backgroundColor: "#FFF7F3",
                    borderRadius: 8,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <TrophyOutlined style={{ color: color.PRIMARY, fontSize: 18 }} />
                  <Typography.Text strong style={{ color: color.PRIMARY }}>
                    {(user.points ?? 1250).toLocaleString()} LODBOD Points
                  </Typography.Text>
                </div>
              )}
            </div>
          </Card>
        </Col>

        <Col xs={24} lg={16}>
          <Card
            title="Account & Personal Details"
            style={{ borderRadius: 10, borderColor: color.BORDER_GREY, marginBottom: 16 }}
          >
            <Descriptions column={{ xs: 1, sm: 2 }} bordered size="small">
              <Descriptions.Item label="Full Name">{fullName || "—"}</Descriptions.Item>
              <Descriptions.Item label="Email">{user.email || "—"}</Descriptions.Item>
              <Descriptions.Item label="Contact Number">
                {user.contactNumber || "—"}
              </Descriptions.Item>
              <Descriptions.Item label="Verification">
                <Tag
                  color={user.isVerified ? "success" : "warning"}
                  icon={<CheckCircleOutlined />}
                >
                  {user.isVerified ? "Verified" : "Unverified"}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Cancelled Orders">
                {user.cancelledOrders ?? 0}
              </Descriptions.Item>
              <Descriptions.Item label="Trip Access">
                {storeProfile.tripAccess ? "Enabled" : "Restricted"}
              </Descriptions.Item>
            </Descriptions>
          </Card>

          {user.company && (
            <Card
              title="Company Details"
              style={{ borderRadius: 10, borderColor: color.BORDER_GREY, marginBottom: 16 }}
            >
              <Descriptions column={{ xs: 1, sm: 2 }} bordered size="small">
                <Descriptions.Item label="Company Name">
                  {user.company.companyName || "—"}
                </Descriptions.Item>
                <Descriptions.Item label="PAN / VAT Number">
                  {user.company.panNumber || "—"}
                </Descriptions.Item>
                <Descriptions.Item label="Registration No.">
                  {user.company.registrationNumber || "—"}
                </Descriptions.Item>
                <Descriptions.Item label="Company Address">
                  {user.company.address || user.address || "—"}
                </Descriptions.Item>
              </Descriptions>
            </Card>
          )}

          <Card
            title="Address Information"
            style={{ borderRadius: 10, borderColor: color.BORDER_GREY }}
          >
            <Descriptions column={{ xs: 1, sm: 2 }} bordered size="small">
              <Descriptions.Item label="Province">
                {addr?.provinceName || "—"}
              </Descriptions.Item>
              <Descriptions.Item label="District">
                {addr?.districtName || "—"}
              </Descriptions.Item>
              <Descriptions.Item label="Local Level / Municipality">
                {addr?.municipalityName || "—"}
              </Descriptions.Item>
              <Descriptions.Item label="Street Address">
                {addr?.streetAddress || user.address || "—"}
              </Descriptions.Item>
            </Descriptions>
          </Card>
        </Col>
      </Row>
    </div>
  );
}

export default ProfileInformationView;
