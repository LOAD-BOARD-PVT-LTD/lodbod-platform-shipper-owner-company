import React, { Suspense } from "react";
import { Skeleton } from "antd";
import PaymentCompletedView from "@/features/billing-refunds/PaymentCompletedView";

export default function SubscriptionPaymentCompletedPage() {
  return (
    <Suspense fallback={<Skeleton active paragraph={{ rows: 6 }} />}>
      <PaymentCompletedView context="subscription" />
    </Suspense>
  );
}
