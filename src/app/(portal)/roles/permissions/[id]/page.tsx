import RolePermissionsView from "@/features/users-roles/RolePermissionsView";

export default async function RolePermissionsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <RolePermissionsView roleId={id} />;
}
