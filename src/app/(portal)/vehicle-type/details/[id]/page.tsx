import VehicleTypeDetailsView from "@/features/fleet/components/types/VehicleTypeDetailsView";

export default async function VehicleTypeDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <VehicleTypeDetailsView typeId={id} />;
}
