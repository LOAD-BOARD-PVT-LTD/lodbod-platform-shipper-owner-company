"use client";

import React, { useEffect, useState } from "react";
import { EditOutlined } from "@ant-design/icons";
import { Button, Card, Descriptions, Empty, Typography } from "antd";
import { useRouter } from "next/navigation";
import type { VehicleCategory } from "@/core/contracts/domain";
import { color } from "@/core/theme/tokens";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { fleetApi } from "../../api/fleetApi";
import { normalizeVehicleCategory } from "../../api/fleetNormalizers";
import { formatDualDate } from "../../utils/plateNumber";

export function VehicleCategoryDetailsView({ categoryId }: { categoryId: string }) {
  const router = useRouter();
  const [category, setCategory] = useState<VehicleCategory | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await fleetApi.getVehicleCategory(categoryId);
        if (active && res.success && res.data) {
          setCategory(normalizeVehicleCategory(res.data));
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [categoryId]);

  return (
    <div>
      <PageHeader
        title={category ? category.name : "Vehicle Category Details"}
        backHref="/vehicle-category"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Vehicle Category", href: "/vehicle-category" },
          { title: category?.name || categoryId },
        ]}
        extra={
          category && (
            <Button
              type="primary"
              icon={<EditOutlined />}
              onClick={() =>
                router.push(`/vehicle-category/edit/${category.vehicleCategoryId}`)
              }
            >
              Edit Category
            </Button>
          )
        }
      />

      <Card
        loading={loading}
        style={{ maxWidth: 760, borderRadius: 12, borderColor: color.BORDER_GREY }}
      >
        {!category ? (
          <Empty description="Vehicle category not found" />
        ) : (
          <Descriptions bordered column={1} size="small">
            <Descriptions.Item label="Category ID">
              #{category.vehicleCategoryId}
            </Descriptions.Item>
            <Descriptions.Item label="Category Name">
              <Typography.Text strong>{category.name}</Typography.Text>
            </Descriptions.Item>
            <Descriptions.Item label="Description">
              {category.description || "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Status">
              <StatusTag status={category.status || "ACTIVE"} />
            </Descriptions.Item>
            <Descriptions.Item label="Created At">
              {formatDualDate(category.createdAt)}
            </Descriptions.Item>
          </Descriptions>
        )}
      </Card>
    </div>
  );
}

export default VehicleCategoryDetailsView;
