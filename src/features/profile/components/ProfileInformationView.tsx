"use client";

import React, { useEffect, useState } from "react";
import {
  Avatar,
  Button,
  Card,
  Col,
  Descriptions,
  Modal,
  Row,
  Skeleton,
  Space,
  Table,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  CheckCircleOutlined,
  EditOutlined,
  EyeOutlined,
  FileTextOutlined,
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
import { unwrapList } from "@/features/shared/utils/dataUtils";

interface ContractHistoryItem {
  contractHistoryId?: number;
  id?: number;
  status?: string;
  contractStartDate?: string;
  contractEndDate?: string;
  created_at?: string;
  createdAt?: string;
  contractDocument?: {
    imagePaths?: string[];
  };
}

interface ContactPersonRow {
  contactPersonId?: number;
  name: string;
  contactNumber: string;
  designation: string;
  email: string;
}

function formatDisplayDate(raw?: string): string {
  if (!raw) return "—";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function ProfileInformationView() {
  const storeProfile = useAppStore((s) => s.userProfile);
  const setStoreProfile = useAppStore((s) => s.setUserProfile);
  const [loading, setLoading] = useState(!storeProfile);
  const [contractHistory, setContractHistory] = useState<ContractHistoryItem[]>([]);
  const [previewDoc, setPreviewDoc] = useState<{ title: string; url: string } | null>(null);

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

  const userId = storeProfile?.user?.userId;
  useEffect(() => {
    if (!userId) return;
    let active = true;
    void (async () => {
      try {
        const res = await bffProxy<unknown>(
          `users/contract-history/${userId}?page=1&limit=10`
        );
        if (active && res.success && res.data) {
          setContractHistory(unwrapList<ContractHistoryItem>(res.data));
        }
      } catch {
        // Optional section for non-contract users
      }
    })();
    return () => {
      active = false;
    };
  }, [userId]);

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
  const isCompany = Boolean(user.company?.companyName);

  const extendedUser = user as unknown as Record<string, unknown>;
  const extendedProfile = storeProfile as unknown as Record<string, unknown>;
  const contactPersons = Array.isArray(extendedProfile.contactPerson)
    ? (extendedProfile.contactPerson as ContactPersonRow[])
    : [];

  const documentEntries: Array<{ label: string; url?: string }> = [
    {
      label: isCompany ? "PAN/VAT Document" : "PAN Document",
      url:
        (extendedUser.PAN as { path?: string } | undefined)?.path ??
        (user.company as { PANVATImage?: { path?: string } } | undefined)?.PANVATImage?.path,
    },
    ...(isCompany
      ? [
          {
            label: "Company Logo",
            url: (user.company as { logo?: { path?: string } } | undefined)?.logo?.path,
          },
          {
            label: "Registration Document",
            url: (user.company as { registrationImage?: { path?: string } } | undefined)
              ?.registrationImage?.path,
          },
        ]
      : [
          {
            label: "Citizenship (Front)",
            url: (extendedUser.citizenshipFront as { path?: string } | undefined)?.path,
          },
          {
            label: "Citizenship (Back)",
            url: (extendedUser.citizenshipBack as { path?: string } | undefined)?.path,
          },
        ]),
    {
      label: "Driving License",
      url:
        (extendedUser.license as { path?: string } | undefined)?.path ??
        (extendedProfile.licenseDocument as { path?: string } | undefined)?.path,
    },
  ].filter((d) => Boolean(d.url));

  const onboardingHref =
    roleCode === "VEHICLE_OWNER"
      ? "/additional-information-vehicle-owner"
      : "/additional-information";

  const contactColumns: ColumnsType<ContactPersonRow> = [
    { title: "Contact Name", dataIndex: "name", key: "name" },
    { title: "Contact Number", dataIndex: "contactNumber", key: "contactNumber" },
    { title: "Designation", dataIndex: "designation", key: "designation" },
    { title: "Email", dataIndex: "email", key: "email" },
  ];

  const historyColumns: ColumnsType<ContractHistoryItem> = [
    {
      title: "Status",
      dataIndex: "status",
      key: "status",
      render: (status: string) => (
        <Tag color={status === "enabled" || status === "ACTIVE" ? "green" : "red"}>
          {status === "enabled" ? "Active" : status || "Inactive"}
        </Tag>
      ),
    },
    {
      title: "Start Date",
      dataIndex: "contractStartDate",
      key: "contractStartDate",
      render: (d: string) => formatDisplayDate(d),
    },
    {
      title: "End Date",
      dataIndex: "contractEndDate",
      key: "contractEndDate",
      render: (d: string) => formatDisplayDate(d),
    },
    {
      title: "Created On",
      key: "createdAt",
      render: (_, r) => formatDisplayDate(r.created_at ?? r.createdAt),
    },
    {
      title: "Document",
      key: "document",
      render: (_, record) => {
        const docUrl = record.contractDocument?.imagePaths?.[0];
        return docUrl ? (
          <Button
            type="link"
            size="small"
            icon={<EyeOutlined />}
            onClick={() => setPreviewDoc({ title: "Contract Document", url: docUrl })}
          >
            View
          </Button>
        ) : (
          "—"
        );
      },
    },
  ];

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
            style={{
              borderRadius: 12,
              borderColor: color.BORDER_GREY,
              height: "100%",
              boxShadow: "0 1px 3px rgba(16, 24, 40, 0.05)",
            }}
          >
            <div style={{ textAlign: "center", padding: "12px 0" }}>
              <Avatar
                size={80}
                icon={<UserOutlined />}
                style={{ backgroundColor: color.PRIMARY, marginBottom: 14 }}
              />
              <Typography.Title level={4} style={{ margin: 0, color: color.TEXT_COLOR }}>
                {user.company?.companyName || fullName}
              </Typography.Title>
              <Typography.Text style={{ color: color.TEXT }}>{fullName}</Typography.Text>
              <div style={{ marginTop: 14 }}>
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
                    border: "1px solid #FCD9CA",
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
            title="Basic Details"
            style={{
              borderRadius: 12,
              borderColor: color.BORDER_GREY,
              marginBottom: 16,
              boxShadow: "0 1px 3px rgba(16, 24, 40, 0.05)",
            }}
          >
            <Descriptions column={{ xs: 1, sm: 2 }} bordered size="small">
              <Descriptions.Item label="First Name">{user.firstName || "—"}</Descriptions.Item>
              <Descriptions.Item label="Middle Name">{user.middleName || "—"}</Descriptions.Item>
              <Descriptions.Item label="Last Name">{user.lastName || "—"}</Descriptions.Item>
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
              style={{
                borderRadius: 12,
                borderColor: color.BORDER_GREY,
                marginBottom: 16,
                boxShadow: "0 1px 3px rgba(16, 24, 40, 0.05)",
              }}
            >
              <Descriptions column={{ xs: 1, sm: 2 }} bordered size="small">
                <Descriptions.Item label="Company Name">
                  {user.company.companyName || "—"}
                </Descriptions.Item>
                <Descriptions.Item label="PAN / VAT Number">
                  {user.company.panNumber || "—"}
                </Descriptions.Item>
                <Descriptions.Item label="Registration Number">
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
            style={{
              borderRadius: 12,
              borderColor: color.BORDER_GREY,
              marginBottom: 16,
              boxShadow: "0 1px 3px rgba(16, 24, 40, 0.05)",
            }}
          >
            <Descriptions column={{ xs: 1, sm: 2 }} bordered size="small">
              <Descriptions.Item label="State / Province">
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

          {isCompany && contactPersons.length > 0 && (
            <Card
              title="Contact Person Details"
              style={{
                borderRadius: 12,
                borderColor: color.BORDER_GREY,
                marginBottom: 16,
                boxShadow: "0 1px 3px rgba(16, 24, 40, 0.05)",
              }}
            >
              <Table
                columns={contactColumns}
                dataSource={contactPersons}
                pagination={false}
                size="small"
                rowKey={(r) => String(r.contactPersonId ?? r.email)}
              />
            </Card>
          )}

          {documentEntries.length > 0 && (
            <Card
              title={isCompany ? "Company Documents" : "Documents"}
              style={{
                borderRadius: 12,
                borderColor: color.BORDER_GREY,
                marginBottom: 16,
                boxShadow: "0 1px 3px rgba(16, 24, 40, 0.05)",
              }}
            >
              <Row gutter={[12, 12]}>
                {documentEntries.map((doc) => (
                  <Col xs={24} sm={12} key={doc.label}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "10px 14px",
                        borderRadius: 8,
                        border: `1px solid ${color.BORDER_GREY}`,
                        backgroundColor: "#FAFAFA",
                      }}
                    >
                      <Space>
                        <FileTextOutlined style={{ color: color.PRIMARY }} />
                        <Typography.Text strong style={{ fontSize: 13 }}>
                          {doc.label}
                        </Typography.Text>
                      </Space>
                      <Button
                        type="link"
                        size="small"
                        icon={<EyeOutlined />}
                        onClick={() => setPreviewDoc({ title: doc.label, url: doc.url! })}
                      >
                        View
                      </Button>
                    </div>
                  </Col>
                ))}
              </Row>
            </Card>
          )}

          {contractHistory.length > 0 && (
            <Card
              title="Contract History"
              style={{
                borderRadius: 12,
                borderColor: color.BORDER_GREY,
                boxShadow: "0 1px 3px rgba(16, 24, 40, 0.05)",
              }}
            >
              <Table
                columns={historyColumns}
                dataSource={contractHistory}
                pagination={false}
                size="small"
                rowKey={(r, idx) => String(r.contractHistoryId ?? r.id ?? idx)}
              />
            </Card>
          )}
        </Col>
      </Row>

      <Modal
        open={Boolean(previewDoc)}
        title={previewDoc?.title ?? "Document Preview"}
        onCancel={() => setPreviewDoc(null)}
        footer={
          previewDoc?.url ? (
            <Button
              type="primary"
              onClick={() => window.open(previewDoc.url, "_blank", "noopener,noreferrer")}
            >
              Open in New Tab
            </Button>
          ) : null
        }
        centered
      >
        {previewDoc && (
          <div style={{ textAlign: "center" }}>
            <img
              src={previewDoc.url}
              alt={previewDoc.title}
              style={{ maxWidth: "100%", maxHeight: "65vh", objectFit: "contain", borderRadius: 8 }}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}

export default ProfileInformationView;
