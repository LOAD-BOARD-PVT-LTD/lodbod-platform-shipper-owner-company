import VehicleOwnerFormView from "@/features/users-roles/VehicleOwnerFormView";

export default async function EditVehicleOwnerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <VehicleOwnerFormView ownerId={id} />;
}
