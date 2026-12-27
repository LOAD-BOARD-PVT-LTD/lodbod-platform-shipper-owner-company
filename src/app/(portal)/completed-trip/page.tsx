import TripListView from "@/features/fleet/components/trips/TripListView";
import { loadTripsWithLabelsServer } from "@/features/fleet/server/tripServer";

export default async function CompletedTripPage() {
  const { trips } = await loadTripsWithLabelsServer({ completedOnly: true });
  return <TripListView initialTrips={trips} completedOnly />;
}
