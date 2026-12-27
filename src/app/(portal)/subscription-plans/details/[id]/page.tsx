import SubscriptionPlanDetailView from "@/features/billing-refunds/SubscriptionPlanDetailView";

export default async function SubscriptionPlanDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <SubscriptionPlanDetailView planId={id} />;
}
