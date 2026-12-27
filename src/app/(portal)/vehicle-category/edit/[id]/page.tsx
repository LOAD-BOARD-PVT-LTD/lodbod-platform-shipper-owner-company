import VehicleCategoryFormView from "@/features/fleet/components/categories/VehicleCategoryFormView";

export default async function VehicleCategoryEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <VehicleCategoryFormView categoryId={id} />;
}
