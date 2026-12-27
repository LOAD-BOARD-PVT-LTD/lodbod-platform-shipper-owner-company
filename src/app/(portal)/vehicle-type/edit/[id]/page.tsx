import VehicleTypeFormView from "@/features/fleet/components/types/VehicleTypeFormView";

export default async function VehicleTypeEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <VehicleTypeFormView typeId={id} />;
}
