import UserDetailsView from "@/features/users-roles/UserDetailsView";

export default async function UserDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <UserDetailsView userId={id} />;
}
