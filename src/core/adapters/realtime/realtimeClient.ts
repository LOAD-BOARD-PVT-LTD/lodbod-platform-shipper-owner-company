"use client";

import type { BackendDriver } from "@/core/contracts/api";
import type { RealtimeAdapter, RealtimeEventMap } from "@/core/contracts/realtime";

export type RealtimeConnectionStatus =
  | "idle"
  | "connecting"
  | "connected"
  | "disconnected"
  | "error";

type HandlerMap = {
  [K in keyof RealtimeEventMap]: Set<(payload: RealtimeEventMap[K]) => void>;
};

export class UnifiedRealtimeClient implements RealtimeAdapter {
  private readonly driver: BackendDriver;
  private socketIoInstance: {
    disconnect: () => void;
    on: (event: string, cb: (...args: unknown[]) => void) => void;
    onAny: (cb: (eventName: string, payload: Record<string, unknown>) => void) => void;
  } | null = null;
  private nativeWs: WebSocket | null = null;
  private mockInterval: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private manuallyDisconnected = false;
  private lastUrl = "";
  private lastTicket = "";
  private status: RealtimeConnectionStatus = "idle";
  private refCount = 0;

  private readonly statusListeners = new Set<(status: RealtimeConnectionStatus) => void>();

  private readonly listeners: HandlerMap = {
    "device.location": new Set(),
    "payment.status": new Set(),
    "notification.created": new Set(),
  };

  constructor(driver: BackendDriver) {
    this.driver = driver;
  }

  getStatus(): RealtimeConnectionStatus {
    return this.status;
  }

  subscribeStatus(handler: (status: RealtimeConnectionStatus) => void): () => void {
    this.statusListeners.add(handler);
    return () => {
      this.statusListeners.delete(handler);
    };
  }

  private setStatus(next: RealtimeConnectionStatus): void {
    if (this.status === next) return;
    this.status = next;
    for (const handler of this.statusListeners) {
      try {
        handler(next);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  private emit<K extends keyof RealtimeEventMap>(event: K, payload: RealtimeEventMap[K]): void {
    for (const handler of this.listeners[event]) {
      try {
        handler(payload);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  private cleanupTransport(): void {
    if (this.mockInterval) {
      clearInterval(this.mockInterval);
      this.mockInterval = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.socketIoInstance) {
      const oldSocket = this.socketIoInstance;
      this.socketIoInstance = null;
      oldSocket.disconnect();
    }
    if (this.nativeWs) {
      const oldWs = this.nativeWs;
      this.nativeWs = null;
      oldWs.onopen = null;
      oldWs.onmessage = null;
      oldWs.onerror = null;
      oldWs.onclose = null;
      oldWs.close();
    }
  }

  acquire(wsUrl: string, tokenOrTicket: string): () => void {
    this.refCount += 1;
    if (this.status === "idle" || this.status === "disconnected" || this.status === "error") {
      this.connect(wsUrl, tokenOrTicket);
    }

    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.release();
    };
  }

  release(): void {
    this.refCount = Math.max(0, this.refCount - 1);
    if (this.refCount === 0) {
      this.disconnect();
    }
  }

  connect(wsUrl: string, tokenOrTicket: string): void {
    this.manuallyDisconnected = false;
    this.lastUrl = wsUrl;
    this.lastTicket = tokenOrTicket;

    this.cleanupTransport();
    this.setStatus("connecting");

    if (this.driver === "mock") {
      this.startMockSimulator();
      return;
    }

    if (this.driver === "legacy") {
      void this.connectLegacySocketIo(wsUrl, tokenOrTicket);
      return;
    }

    this.connectRustNativeWs(wsUrl, tokenOrTicket);
  }

  private startMockSimulator(): void {
    if (this.mockInterval) return;
    let tick = 0;
    this.setStatus("connected");
    this.mockInterval = setInterval(() => {
      tick += 1;
      const offset = Math.sin(tick * 0.4) * 0.004;
      this.emit("device.location", {
        vehicleId: tick % 2 === 0 ? 501 : 502,
        vehicleNumber: tick % 2 === 0 ? "Ma Pra-03-001-Kha-4821" : "Ba Pra-01-004-Kha-9104",
        driverName: tick % 2 === 0 ? "Ramesh Gurung" : "Suman Tamang",
        latitude: (tick % 2 === 0 ? 27.5162 : 27.7024) + offset,
        longitude: (tick % 2 === 0 ? 84.8981 : 84.4272) + offset,
        speed: 42 + (tick % 12),
        heading: (tick * 25) % 360,
        tripId: tick % 2 === 0 ? 701 : 702,
        tripStatus: tick % 2 === 0 ? "en_route" : "journey_started",
        locationReach: false,
        timestamp: new Date().toISOString(),
      });
    }, 3500);
  }

  private async connectLegacySocketIo(wsUrl: string, tokenOrTicket: string): Promise<void> {
    if (!wsUrl) {
      this.setStatus("error");
      return;
    }
    const { io } = await import("socket.io-client");
    if (this.manuallyDisconnected) return;

    this.cleanupTransport();

    const socket = io(wsUrl, {
      path: "/socket.io",
      transports: ["websocket"],
      auth: { token: tokenOrTicket },
    });

    this.socketIoInstance = socket as unknown as UnifiedRealtimeClient["socketIoInstance"];

    socket.on("connect", () => {
      if (this.socketIoInstance !== (socket as unknown)) return;
      this.setStatus("connected");
    });

    socket.on("disconnect", () => {
      if (this.socketIoInstance !== (socket as unknown)) return;
      this.setStatus("disconnected");
    });

    socket.on("connect_error", () => {
      if (this.socketIoInstance !== (socket as unknown)) return;
      this.setStatus("error");
    });

    socket.on("device_event", (data: Record<string, unknown>) => {
      if (this.socketIoInstance !== (socket as unknown)) return;
      const content = (data?.content ?? data) as Record<string, unknown>;
      this.emit("device.location", {
        vehicleId: Number(content.vehicleId ?? 0),
        vehicleNumber: String(content.vehicleNumber ?? ""),
        driverName: content.driverName ? String(content.driverName) : undefined,
        latitude: Number(content.latitude ?? 27.7),
        longitude: Number(content.longitude ?? 85.3),
        speed: Number(content.speed ?? 0),
        heading: Number(content.heading ?? 0),
        tripId: content.tripId ? Number(content.tripId) : null,
        tripStatus: content.tripStatus ? String(content.tripStatus) : null,
        locationReach: Boolean(content.locationReach),
        timestamp: new Date().toISOString(),
      });
    });

    socket.onAny((eventName: string, payload: Record<string, unknown>) => {
      if (this.socketIoInstance !== (socket as unknown)) return;
      if (eventName.startsWith("payment_status_update-")) {
        const validationTraceId = eventName.replace("payment_status_update-", "");
        this.emit("payment.status", {
          validationTraceId,
          status: (payload?.status as RealtimeEventMap["payment.status"]["status"]) ?? "PENDING",
          message: payload?.message ? String(payload.message) : undefined,
        });
      }
    });
  }

  private connectRustNativeWs(wsUrl: string, tokenOrTicket: string): void {
    if (!wsUrl || typeof WebSocket === "undefined") {
      this.setStatus("error");
      return;
    }

    this.cleanupTransport();

    const sep = wsUrl.includes("?") ? "&" : "?";
    const ws = new WebSocket(`${wsUrl}${sep}ticket=${encodeURIComponent(tokenOrTicket)}`);
    this.nativeWs = ws;

    ws.onopen = () => {
      if (this.nativeWs !== ws) return;
      this.setStatus("connected");
    };

    ws.onmessage = (msg) => {
      if (this.nativeWs !== ws) return;
      try {
        const parsed = JSON.parse(String(msg.data)) as {
          event: keyof RealtimeEventMap;
          payload: RealtimeEventMap[keyof RealtimeEventMap];
        };
        if (parsed.event && parsed.event in this.listeners) {
          this.emit(parsed.event, parsed.payload as never);
        }
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onerror = () => {
      if (this.nativeWs !== ws) return;
      this.setStatus("error");
    };

    ws.onclose = () => {
      if (this.nativeWs !== ws) return;
      this.nativeWs = null;
      this.setStatus("disconnected");
      if (!this.manuallyDisconnected && this.refCount > 0) {
        this.reconnectTimer = setTimeout(() => {
          if (!this.manuallyDisconnected) {
            this.setStatus("connecting");
            this.connectRustNativeWs(this.lastUrl, this.lastTicket);
          }
        }, 3000);
      }
    };
  }

  disconnect(): void {
    this.manuallyDisconnected = true;
    this.refCount = 0;
    this.cleanupTransport();
    this.setStatus("disconnected");
  }

  subscribe<K extends keyof RealtimeEventMap>(
    event: K,
    handler: (payload: RealtimeEventMap[K]) => void
  ): () => void {
    this.listeners[event].add(handler);
    return () => {
      this.listeners[event].delete(handler);
    };
  }
}

let sharedClient: UnifiedRealtimeClient | null = null;
let sharedDriver: BackendDriver | null = null;

export function getRealtimeClient(driver: BackendDriver): UnifiedRealtimeClient {
  if (!sharedClient || sharedDriver !== driver) {
    sharedClient?.disconnect();
    sharedClient = new UnifiedRealtimeClient(driver);
    sharedDriver = driver;
  }
  return sharedClient;
}
