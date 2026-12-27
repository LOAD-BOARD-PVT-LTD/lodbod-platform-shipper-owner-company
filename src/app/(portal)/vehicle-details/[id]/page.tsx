import VehicleDetailsView from "@/features/fleet/components/vehicles/VehicleDetailsView";

export default async function ReviewVehicleDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <VehicleDetailsView vehicleId={id} reviewMode />;
}
