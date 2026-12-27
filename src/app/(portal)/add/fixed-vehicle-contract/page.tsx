import React, { Suspense } from "react";
import { Skeleton } from "antd";
import FixedVehicleContractFormView from "@/features/contracts/FixedVehicleContractFormView";

export default function AddFixedVehicleContractPage() {
  return (
    <Suspense fallback={<Skeleton active paragraph={{ rows: 6 }} />}>
      <FixedVehicleContractFormView mode="add" />
    </Suspense>
  );
}
