import VehicleSubscriptionPlanView from "@/features/billing-refunds/VehicleSubscriptionPlanView";

export default async function VehicleSubscriptionPlanPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <VehicleSubscriptionPlanView vehicleId={id} />;
}
