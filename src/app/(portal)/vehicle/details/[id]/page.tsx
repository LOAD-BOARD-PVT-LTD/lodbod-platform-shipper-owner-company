import VehicleDetailsView from "@/features/fleet/components/vehicles/VehicleDetailsView";

export default async function VehicleDetailsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ review?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  return <VehicleDetailsView vehicleId={id} reviewMode={sp?.review === "1"} />;
}
