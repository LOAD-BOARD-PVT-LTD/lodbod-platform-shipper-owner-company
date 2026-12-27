import VehicleShiftRequestDetailsView from "@/features/fleet/components/shift-requests/VehicleShiftRequestDetailsView";

export default async function VehicleShiftRequestDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <VehicleShiftRequestDetailsView requestId={id} />;
}
