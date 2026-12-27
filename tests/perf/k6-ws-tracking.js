import http from "k6/http";
import ws from "k6/ws";
import { check, sleep } from "k6";
import { Counter, Trend } from "k6/metrics";

const BASE_URL = (__ENV.BASE_URL || "http://127.0.0.1:3100").replace(/\/+$/, "");
const WS_URL_OVERRIDE = __ENV.WS_URL || "";
const LOGIN_EMAIL = __ENV.LOGIN_EMAIL || "admin@lodbod.test";
const LOGIN_PASSWORD = __ENV.LOGIN_PASSWORD || "Password123!";

export const wsFrameLatency = new Trend("ws_frame_latency", true);
export const wsMessagesReceived = new Counter("ws_messages_received");

export const options = {
  scenarios: {
    concurrent_fleet_streams: {
      executor: "ramping-vus",
      startVUs: 5,
      stages: [
        { duration: __ENV.RAMP_UP || "15s", target: Number(__ENV.WS_VUS || 50) },
        { duration: __ENV.HOLD_TIME || "45s", target: Number(__ENV.WS_VUS || 50) },
        { duration: "10s", target: 0 },
      ],
      gracefulRampDown: "5s",
    },
  },
  thresholds: {
    ws_connecting: ["p(95)<500"],
    ws_frame_latency: ["p(95)<250"],
    checks: ["rate>0.99"],
  },
};

function extractSessionCookie(res) {
  const cookies = res.cookies && res.cookies.lodbod_session;
  if (Array.isArray(cookies) && cookies.length > 0) {
    return `lodbod_session=${cookies[0].value}`;
  }
  const setCookie = res.headers["Set-Cookie"] || res.headers["set-cookie"] || "";
  const match = String(setCookie).match(/lodbod_session=([^;]+)/);
  return match ? `lodbod_session=${match[1]}` : "";
}

export function setup() {
  const loginRes = http.post(
    `${BASE_URL}/api/bff/auth/login`,
    JSON.stringify({ username: LOGIN_EMAIL, password: LOGIN_PASSWORD }),
    { headers: { "Content-Type": "application/json" } }
  );
  check(loginRes, { "ws setup login 200": (r) => r.status === 200 });

  const sessionCookie = extractSessionCookie(loginRes);
  const wsInfoRes = http.get(`${BASE_URL}/api/bff/ws-info`, {
    headers: { Cookie: sessionCookie },
  });
  check(wsInfoRes, { "ws-info 200": (r) => r.status === 200 });

  const wsInfo = wsInfoRes.json("data") || {};
  return {
    sessionCookie,
    backendDriver: wsInfo.backendDriver || "mock",
    wsUrl: WS_URL_OVERRIDE || wsInfo.wsUrl || "",
    ticket: wsInfo.ticket || "",
  };
}

export default function runWsTracking(data) {
  // Refresh short-lived WS ticket per VU iteration
  const infoRes = http.get(`${BASE_URL}/api/bff/ws-info`, {
    headers: { Cookie: data.sessionCookie },
  });
  check(infoRes, {
    "ws-info ticket fetched": (r) => r.status === 200 && Boolean(r.json("data.ticket")),
  });

  const info = infoRes.json("data") || {};
  const targetBaseUrl = WS_URL_OVERRIDE || info.wsUrl || data.wsUrl;
  const ticket = info.ticket || data.ticket;

  if (!targetBaseUrl) {
    // Mock mode simulates GPS telemetry client-side without an external WS broker.
    // Poll vehicle-locations snapshot to keep load realistic when WS_URL is unset.
    const snapRes = http.get(`${BASE_URL}/api/bff/proxy/vehicle/vehicle-locations`, {
      headers: { Cookie: data.sessionCookie },
    });
    check(snapRes, {
      "mock fallback vehicle-locations 200": (r) => r.status === 200,
    });
    wsFrameLatency.add(snapRes.timings.duration);
    sleep(1);
    return;
  }

  const sep = targetBaseUrl.includes("?") ? "&" : "?";
  const fullWsUrl = `${targetBaseUrl}${sep}ticket=${encodeURIComponent(ticket)}`;

  const res = ws.connect(fullWsUrl, {}, function (socket) {
    let pingSentAt = 0;

    socket.on("open", () => {
      pingSentAt = Date.now();
      socket.send(JSON.stringify({ type: "subscribe", channels: ["device.location"] }));

      socket.setInterval(() => {
        pingSentAt = Date.now();
        socket.send(JSON.stringify({ type: "ping", ts: pingSentAt }));
      }, 3000);
    });

    socket.on("message", (raw) => {
      const now = Date.now();
      try {
        const msg = JSON.parse(raw);
        wsMessagesReceived.add(1);

        if (msg.payload && msg.payload.timestamp) {
          const eventTs = Date.parse(msg.payload.timestamp);
          if (!Number.isNaN(eventTs) && now >= eventTs) {
            wsFrameLatency.add(now - eventTs);
          }
        } else if (pingSentAt > 0) {
          wsFrameLatency.add(now - pingSentAt);
        }

        check(msg, {
          "valid realtime frame shape": (m) =>
            Boolean(m.event || m.type === "pong" || m.type === "subscribed"),
        });
      } catch {
        check(raw, { "frame is valid json": () => false });
      }
    });

    socket.setTimeout(() => {
      socket.close();
    }, 10000);
  });

  check(res, {
    "websocket handshake 101": (r) => r && r.status === 101,
  });
}
