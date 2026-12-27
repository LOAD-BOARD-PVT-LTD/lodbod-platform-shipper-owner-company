import React, { Suspense } from "react";
import { Skeleton } from "antd";
import BidComparisonView from "@/features/orders/BidComparisonView";

async function BidComparisonLoader({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BidComparisonView requestId={id} />;
}

export default function BidRequestDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<Skeleton active paragraph={{ rows: 6 }} />}>
      <BidComparisonLoader params={params} />
    </Suspense>
  );
}
