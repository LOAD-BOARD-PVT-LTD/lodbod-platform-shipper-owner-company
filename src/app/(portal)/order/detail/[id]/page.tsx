import React, { Suspense } from "react";
import { Skeleton } from "antd";
import OrderDetailView from "@/features/orders/OrderDetailView";

async function OrderDetailLoader({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OrderDetailView orderId={id} />;
}

export default function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<Skeleton active paragraph={{ rows: 6 }} />}>
      <OrderDetailLoader params={params} />
    </Suspense>
  );
}
