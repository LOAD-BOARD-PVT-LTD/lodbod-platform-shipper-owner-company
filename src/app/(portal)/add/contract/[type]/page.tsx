import React, { Suspense } from "react";
import { Skeleton } from "antd";
import ContractFormView from "@/features/contracts/ContractFormView";

async function AddContractLoader({ params }: { params: Promise<{ type: string }> }) {
  const { type } = await params;
  return <ContractFormView type={type} />;
}

export default function AddContractPage({
  params,
}: {
  params: Promise<{ type: string }>;
}) {
  return (
    <Suspense fallback={<Skeleton active paragraph={{ rows: 6 }} />}>
      <AddContractLoader params={params} />
    </Suspense>
  );
}
