import React, { Suspense } from "react";
import { Skeleton } from "antd";
import ContractDetailsView from "@/features/contracts/ContractDetailsView";

async function ContractDetailsLoader({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ContractDetailsView id={id} />;
}

export default function ContractDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<Skeleton active paragraph={{ rows: 6 }} />}>
      <ContractDetailsLoader params={params} />
    </Suspense>
  );
}
