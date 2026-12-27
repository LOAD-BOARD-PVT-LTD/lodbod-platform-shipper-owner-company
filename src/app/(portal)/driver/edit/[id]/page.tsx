import DriverFormView from "@/features/users-roles/DriverFormView";

export default async function EditDriverPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <DriverFormView driverId={id} />;
}
