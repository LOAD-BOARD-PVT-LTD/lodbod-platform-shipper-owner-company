import VehicleCategoryDetailsView from "@/features/fleet/components/categories/VehicleCategoryDetailsView";

export default async function VehicleCategoryDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <VehicleCategoryDetailsView categoryId={id} />;
}
