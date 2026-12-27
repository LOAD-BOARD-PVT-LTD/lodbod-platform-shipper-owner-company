import ShipperFormView from "@/features/users-roles/ShipperFormView";

export default async function EditShipperPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ShipperFormView shipperId={id} />;
}
