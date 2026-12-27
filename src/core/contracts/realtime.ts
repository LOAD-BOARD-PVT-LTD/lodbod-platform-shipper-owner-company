import type { BackendDriver } from "./api";

export type RealtimeEventMap = {
  "device.location": {
    vehicleId: number;
    vehicleNumber: string;
    driverName?: string;
    latitude: number;
    longitude: number;
    speed: number;
    heading: number;
    tripId?: number | null;
    tripStatus?: string | null;
    locationReach?: boolean;
    timestamp: string;
  };
  "payment.status": {
    validationTraceId: string;
    status: "PARSED" | "COMPLETED" | "FAILED" | "PENDING";
    message?: string;
  };
  "notification.created": {
    notificationId: number;
    title: string;
    body: string;
    type: "order" | "trip" | "driver" | "vehicle" | "other";
    createdAt: string;
  };
};

export interface RealtimeAdapter {
  connect(wsUrl: string, tokenOrTicket: string): void;
  disconnect(): void;
  subscribe<K extends keyof RealtimeEventMap>(
    event: K,
    handler: (payload: RealtimeEventMap[K]) => void
  ): () => void;
}

export interface WsInfoPayload {
  backendDriver: BackendDriver;
  wsUrl: string;
  ticket: string;
  expiresAt: string;
}
