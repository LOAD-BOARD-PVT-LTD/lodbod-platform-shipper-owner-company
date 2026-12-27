import VirtualCheckpointFormView from "@/features/fleet/components/checkpoints/VirtualCheckpointFormView";

export default async function VirtualCheckpointEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <VirtualCheckpointFormView checkpointId={id} />;
}
