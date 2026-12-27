import TripListView from "@/features/fleet/components/trips/TripListView";
import { loadTripsWithLabelsServer } from "@/features/fleet/server/tripServer";

export default async function TripPage() {
  const { trips } = await loadTripsWithLabelsServer({ completedOnly: false });
  return <TripListView initialTrips={trips} completedOnly={false} />;
}
