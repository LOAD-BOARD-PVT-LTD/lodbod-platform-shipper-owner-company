import React, { Suspense } from "react";
import { Skeleton } from "antd";
import BidHistoryView from "@/features/orders/BidHistoryView";

async function BidHistoryLoader({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BidHistoryView id={id} />;
}

export default function OrderHistoryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<Skeleton active paragraph={{ rows: 6 }} />}>
      <BidHistoryLoader params={params} />
    </Suspense>
  );
}
