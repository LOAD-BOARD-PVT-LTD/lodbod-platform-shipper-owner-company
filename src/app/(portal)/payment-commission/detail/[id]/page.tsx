import PaymentCommissionDetailView from "@/features/billing-refunds/PaymentCommissionDetailView";

export default async function PaymentCommissionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PaymentCommissionDetailView partnerId={id} />;
}
