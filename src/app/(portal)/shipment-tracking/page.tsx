import { loadShipmentTrackingInitialServer } from "@/features/fleet/server/tripServer";
import ShipmentTrackingView from "@/features/live-tracking/components/ShipmentTrackingView";

export default async function ShipmentTrackingPage() {
  const { trips, vehicleLocations } = await loadShipmentTrackingInitialServer();
  return (
    <ShipmentTrackingView
      initialTrips={trips}
      initialVehicleLocations={vehicleLocations}
    />
  );
}
