import PaymentCommissionEditView from "@/features/billing-refunds/PaymentCommissionEditView";

export default async function PaymentCommissionEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PaymentCommissionEditView partnerId={id} />;
}
