import http from "k6/http";
import { check, group, sleep } from "k6";
import { Trend, Rate } from "k6/metrics";

const BASE_URL = (__ENV.BASE_URL || "http://127.0.0.1:3100").replace(/\/+$/, "");
const LOGIN_EMAIL = __ENV.LOGIN_EMAIL || "admin@lodbod.test";
const LOGIN_PASSWORD = __ENV.LOGIN_PASSWORD || "Password123!";
const SELECTED_SCENARIO = __ENV.SCENARIO || "all";

export const loginDuration = new Trend("login_duration", true);
export const pageLoadDuration = new Trend("page_load_duration", true);
export const bffErrorRate = new Rate("bff_error_rate");

const ALL_SCENARIOS = {
  smoke: {
    executor: "constant-vus",
    vus: 5,
    duration: __ENV.SMOKE_DURATION || "30s",
    exec: "mixedWorkload",
  },
  steady_100rps: {
    executor: "constant-arrival-rate",
    rate: 100,
    timeUnit: "1s",
    duration: __ENV.STEADY_DURATION || "2m",
    preAllocatedVUs: 30,
    maxVUs: 120,
    startTime: "30s",
    exec: "mixedWorkload",
  },
  spike_200rps: {
    executor: "constant-arrival-rate",
    rate: 200,
    timeUnit: "1s",
    duration: __ENV.SPIKE_DURATION || "1m",
    preAllocatedVUs: 60,
    maxVUs: 250,
    startTime: "2m30s",
    exec: "mixedWorkload",
  },
};

export const options = {
  scenarios:
    SELECTED_SCENARIO !== "all" && ALL_SCENARIOS[SELECTED_SCENARIO]
      ? {
          [SELECTED_SCENARIO]: {
            ...ALL_SCENARIOS[SELECTED_SCENARIO],
            startTime: "0s",
          },
        }
      : ALL_SCENARIOS,
  thresholds: {
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<500"],
    login_duration: ["p(95)<2000"],
    page_load_duration: ["p(95)<3000"],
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
  const healthRes = http.get(`${BASE_URL}/api/health`);
  check(healthRes, {
    "health endpoint is 200": (r) => r.status === 200,
  });

  const loginRes = http.post(
    `${BASE_URL}/api/bff/auth/login`,
    JSON.stringify({
      username: LOGIN_EMAIL,
      password: LOGIN_PASSWORD,
      rememberMe: true,
    }),
    { headers: { "Content-Type": "application/json" } }
  );

  const ok = check(loginRes, {
    "setup login succeeded": (r) => r.status === 200,
  });
  if (!ok) {
    throw new Error(`Setup login failed: ${loginRes.status} ${loginRes.body}`);
  }

  return {
    sessionCookie: extractSessionCookie(loginRes),
  };
}

export function mixedWorkload(data) {
  const authHeaders = {
    Cookie: data.sessionCookie,
    Accept: "application/json",
  };
  const jsonAuthHeaders = {
    ...authHeaders,
    "Content-Type": "application/json",
  };

  const roll = Math.random();

  if (roll < 0.05) {
    group("auth_login", () => {
      const fedRes = http.post(
        `${BASE_URL}/api/bff/auth/federate`,
        JSON.stringify({ username: LOGIN_EMAIL }),
        { headers: { "Content-Type": "application/json" }, tags: { endpoint: "auth/federate" } }
      );
      const loginRes = http.post(
        `${BASE_URL}/api/bff/auth/login`,
        JSON.stringify({ username: LOGIN_EMAIL, password: LOGIN_PASSWORD }),
        { headers: { "Content-Type": "application/json" }, tags: { endpoint: "auth/login" } }
      );
      loginDuration.add(fedRes.timings.duration + loginRes.timings.duration);
      const passed = check(loginRes, {
        "login status 200": (r) => r.status === 200,
        "login success envelope": (r) => r.json("success") === true,
      });
      bffErrorRate.add(!passed);
    });
  } else if (roll < 0.2) {
    group("ssr_page_load", () => {
      const pages = ["/", "/orders", "/live-tracking", "/GPS-report", "/vehicle"];
      const target = pages[Math.floor(Math.random() * pages.length)];
      const res = http.get(`${BASE_URL}${target}`, {
        headers: { Cookie: data.sessionCookie, Accept: "text/html" },
        tags: { endpoint: `ssr:${target}` },
      });
      pageLoadDuration.add(res.timings.duration);
      const passed = check(res, {
        "SSR status 200": (r) => r.status === 200,
        "SSR HTML non-empty": (r) => (r.body || "").length > 500,
      });
      bffErrorRate.add(!passed);
    });
  } else if (roll < 0.35) {
    group("bff_bootstrap", () => {
      const res = http.get(`${BASE_URL}/api/bff/bootstrap`, {
        headers: authHeaders,
        tags: { endpoint: "bootstrap" },
      });
      const passed = check(res, {
        "bootstrap 200": (r) => r.status === 200,
      });
      bffErrorRate.add(!passed);
    });
  } else if (roll < 0.52) {
    group("bff_dashboard", () => {
      const res = http.get(`${BASE_URL}/api/bff/dashboard`, {
        headers: authHeaders,
        tags: { endpoint: "dashboard" },
      });
      const passed = check(res, {
        "dashboard 200": (r) => r.status === 200,
      });
      bffErrorRate.add(!passed);
    });
  } else if (roll < 0.67) {
    group("bff_reference_vehicle_types", () => {
      const res = http.get(`${BASE_URL}/api/bff/reference/vehicle-types`, {
        headers: authHeaders,
        tags: { endpoint: "reference/vehicle-types" },
      });
      const passed = check(res, {
        "vehicle-types 200": (r) => r.status === 200,
      });
      bffErrorRate.add(!passed);
    });
  } else if (roll < 0.85) {
    group("bff_proxy_order", () => {
      const res = http.get(`${BASE_URL}/api/bff/proxy/order?page=1&limit=10`, {
        headers: authHeaders,
        tags: { endpoint: "proxy/order" },
      });
      const passed = check(res, {
        "proxy/order 200": (r) => r.status === 200,
      });
      bffErrorRate.add(!passed);
    });
  } else {
    group("bff_geo_reverse_batch", () => {
      const payload = JSON.stringify({
        coordinates: [
          { lat: 27.671041, lng: 85.307422 },
          { lat: 27.0104, lng: 84.8777 },
          { lat: 27.7024, lng: 84.4272 },
        ],
      });
      const res = http.post(`${BASE_URL}/api/bff/geo/reverse-batch`, payload, {
        headers: jsonAuthHeaders,
        tags: { endpoint: "geo/reverse-batch" },
      });
      const passed = check(res, {
        "geo/reverse-batch 200": (r) => r.status === 200,
      });
      bffErrorRate.add(!passed);
    });
  }

  sleep(0.05);
}
