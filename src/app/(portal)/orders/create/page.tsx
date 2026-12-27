import React, { Suspense } from "react";
import { Skeleton } from "antd";
import { getCachedReferenceData } from "@/core/cache/referenceCache";
import type { UnitOption, VehicleType } from "@/core/contracts/domain";
import OrderCreateWizard from "@/features/orders/OrderCreateWizard";

async function OrderCreateContent() {
  const [unitsRaw, vehicleTypesRaw] = await Promise.all([
    getCachedReferenceData("units"),
    getCachedReferenceData("vehicle-types"),
  ]);

  const initialUnits = Array.isArray(unitsRaw) ? (unitsRaw as UnitOption[]) : [];
  const initialVehicleTypes = Array.isArray(vehicleTypesRaw)
    ? (vehicleTypesRaw as VehicleType[])
    : [];

  return (
    <OrderCreateWizard
      initialUnits={initialUnits}
      initialVehicleTypes={initialVehicleTypes}
    />
  );
}

export default function OrderCreatePage() {
  return (
    <Suspense fallback={<Skeleton active paragraph={{ rows: 8 }} />}>
      <OrderCreateContent />
    </Suspense>
  );
}
