import React, { Suspense } from "react";
import { Skeleton } from "antd";
import FixedVehicleContractFormView from "@/features/contracts/FixedVehicleContractFormView";

export default function EditFixedVehicleContractPage() {
  return (
    <Suspense fallback={<Skeleton active paragraph={{ rows: 6 }} />}>
      <FixedVehicleContractFormView mode="edit" />
    </Suspense>
  );
}
