"use client";

import React, { useEffect, useState } from "react";
import { EditOutlined } from "@ant-design/icons";
import { Button, Card, Descriptions, Empty, Typography } from "antd";
import { useRouter } from "next/navigation";
import { color } from "@/core/theme/tokens";
import PageHeader from "@/features/shared/components/PageHeader";
import StatusTag from "@/features/shared/components/StatusTag";
import { fleetApi } from "../../api/fleetApi";
import { normalizeVehicleType, type NormalizedVehicleType } from "../../api/fleetNormalizers";

export function VehicleTypeDetailsView({ typeId }: { typeId: string }) {
  const router = useRouter();
  const [vehicleType, setVehicleType] = useState<NormalizedVehicleType | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await fleetApi.getVehicleType(typeId);
        if (active && res.success && res.data) {
          setVehicleType(normalizeVehicleType(res.data));
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [typeId]);

  return (
    <div>
      <PageHeader
        title={vehicleType ? vehicleType.name : "Vehicle Type Details"}
        backHref="/vehicle-type"
        breadcrumbs={[
          { title: "Dashboard", href: "/" },
          { title: "Vehicle Type", href: "/vehicle-type" },
          { title: vehicleType?.name || typeId },
        ]}
        extra={
          vehicleType && (
            <Button
              type="primary"
              icon={<EditOutlined />}
              onClick={() => router.push(`/vehicle-type/edit/${vehicleType.vehicleTypeId}`)}
            >
              Edit Type
            </Button>
          )
        }
      />

      <Card
        loading={loading}
        style={{ maxWidth: 760, borderRadius: 12, borderColor: color.BORDER_GREY }}
      >
        {!vehicleType ? (
          <Empty description="Vehicle type not found" />
        ) : (
          <Descriptions bordered column={{ xs: 1, md: 2 }} size="small">
            <Descriptions.Item label="Type ID">#{vehicleType.vehicleTypeId}</Descriptions.Item>
            <Descriptions.Item label="Type Name">
              <Typography.Text strong>{vehicleType.name}</Typography.Text>
            </Descriptions.Item>
            <Descriptions.Item label="Vehicle Category">
              {vehicleType.categoryName || `#${vehicleType.vehicleCategoryId}`}
            </Descriptions.Item>
            <Descriptions.Item label="Vehicle Capacity">
              {vehicleType.capacity !== undefined
                ? `${vehicleType.capacity} ${vehicleType.unitName || "Ton"}`
                : "—"}
            </Descriptions.Item>
            <Descriptions.Item label="No. of Tires">
              {vehicleType.tireCount ?? vehicleType.axleCount ?? "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Dimension (L × B × H)">
              {vehicleType.lengthFt && vehicleType.widthFt && vehicleType.heightFt
                ? `${vehicleType.lengthFt} × ${vehicleType.widthFt} × ${vehicleType.heightFt} ${
                    vehicleType.dimensionUnitName || "ft"
                  }`
                : "—"}
            </Descriptions.Item>
            <Descriptions.Item label="Status">
              <StatusTag status={vehicleType.status || "ACTIVE"} />
            </Descriptions.Item>
          </Descriptions>
        )}
      </Card>
    </div>
  );
}

export default VehicleTypeDetailsView;
