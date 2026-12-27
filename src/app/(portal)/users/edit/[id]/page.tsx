import UserFormView from "@/features/users-roles/UserFormView";

export default async function EditUserPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <UserFormView userId={id} />;
}
