import TripFormView from "@/features/fleet/components/trips/TripFormView";

export default async function TripEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TripFormView tripId={id} />;
}
