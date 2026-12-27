import React, { Suspense } from "react";
import { Skeleton } from "antd";
import OrderDetailView from "@/features/orders/OrderDetailView";

async function OrderDetailsTypedLoader({
  params,
}: {
  params: Promise<{ orderType: string; orderId: string }>;
}) {
  const { orderType, orderId } = await params;
  return <OrderDetailView orderId={orderId} orderType={orderType} />;
}

export default function OrderDetailsTypedPage({
  params,
}: {
  params: Promise<{ orderType: string; orderId: string }>;
}) {
  return (
    <Suspense fallback={<Skeleton active paragraph={{ rows: 6 }} />}>
      <OrderDetailsTypedLoader params={params} />
    </Suspense>
  );
}
