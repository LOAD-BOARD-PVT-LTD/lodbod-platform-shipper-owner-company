import React, { Suspense } from "react";
import { Skeleton } from "antd";
import ExpiredRequestView from "@/features/orders/ExpiredRequestView";

async function ExpiredRequestLoader({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ExpiredRequestView id={id} />;
}

export default function ExpiredRequestPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<Skeleton active paragraph={{ rows: 6 }} />}>
      <ExpiredRequestLoader params={params} />
    </Suspense>
  );
}
