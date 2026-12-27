import ShipperDetailsView from "@/features/users-roles/ShipperDetailsView";

export default async function ShipperDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ShipperDetailsView shipperId={id} />;
}
