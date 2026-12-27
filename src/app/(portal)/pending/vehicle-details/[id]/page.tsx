import VehicleDetailsView from "@/features/fleet/components/vehicles/VehicleDetailsView";

export default async function PendingVehicleDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <VehicleDetailsView vehicleId={id} reviewMode tqmsEndpoint />;
}
