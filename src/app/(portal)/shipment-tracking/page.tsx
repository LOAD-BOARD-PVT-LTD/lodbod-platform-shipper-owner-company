import React, { Suspense } from "react";
import { Skeleton } from "antd";
import { loadShipmentTrackingInitialServer } from "@/features/fleet/server/tripServer";
import ShipmentTrackingView from "@/features/live-tracking/components/ShipmentTrackingView";

async function ShipmentTrackingBoundary() {
  const { trips, vehicleLocations } = await loadShipmentTrackingInitialServer();
  return (
    <ShipmentTrackingView
      initialTrips={trips}
      initialVehicleLocations={vehicleLocations}
    />
  );
}

export default function ShipmentTrackingPage() {
  return (
    <Suspense fallback={<Skeleton active paragraph={{ rows: 10 }} />}>
      <ShipmentTrackingBoundary />
    </Suspense>
  );
}
