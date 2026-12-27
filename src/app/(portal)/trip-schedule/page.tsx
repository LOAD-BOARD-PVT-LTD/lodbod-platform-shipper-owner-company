import TripScheduleView from "@/features/fleet/components/trips/TripScheduleView";
import { loadTripsWithLabelsServer } from "@/features/fleet/server/tripServer";

export default async function TripSchedulePage() {
  const { trips } = await loadTripsWithLabelsServer({ completedOnly: false, limit: 100 });
  return <TripScheduleView initialTrips={trips} />;
}
