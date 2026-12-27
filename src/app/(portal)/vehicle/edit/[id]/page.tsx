import VehicleFormView from "@/features/fleet/components/vehicles/VehicleFormView";

export default async function VehicleEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <VehicleFormView vehicleId={id} />;
}
