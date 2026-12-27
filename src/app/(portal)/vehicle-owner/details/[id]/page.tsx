import VehicleOwnerDetailsView from "@/features/users-roles/VehicleOwnerDetailsView";

export default async function VehicleOwnerDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <VehicleOwnerDetailsView ownerId={id} />;
}
