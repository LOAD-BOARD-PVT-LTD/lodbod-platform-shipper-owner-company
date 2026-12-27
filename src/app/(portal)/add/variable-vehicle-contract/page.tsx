import React, { Suspense } from "react";
import { Skeleton } from "antd";
import VariableVehicleContractFormView from "@/features/contracts/VariableVehicleContractFormView";

export default function AddVariableVehicleContractPage() {
  return (
    <Suspense fallback={<Skeleton active paragraph={{ rows: 6 }} />}>
      <VariableVehicleContractFormView mode="add" />
    </Suspense>
  );
}
