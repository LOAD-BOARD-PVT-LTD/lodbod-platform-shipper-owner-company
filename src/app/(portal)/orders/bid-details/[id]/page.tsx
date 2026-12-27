import React, { Suspense } from "react";
import { Skeleton } from "antd";
import BidDetailsView from "@/features/orders/BidDetailsView";

async function BidDetailsLoader({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BidDetailsView bidId={id} />;
}

export default function OrderBidDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<Skeleton active paragraph={{ rows: 6 }} />}>
      <BidDetailsLoader params={params} />
    </Suspense>
  );
}
