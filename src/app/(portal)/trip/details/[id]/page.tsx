import TripDetailsView from "@/features/fleet/components/trips/TripDetailsView";
import { loadTripDetailWithLabelsServer } from "@/features/fleet/server/tripServer";

export default async function TripDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { trip, routeCoords } = await loadTripDetailWithLabelsServer(id);
  return <TripDetailsView initialTrip={trip} initialRouteCoords={routeCoords} />;
}
