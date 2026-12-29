import { expect, test, type Page } from "@playwright/test";

const ALL_PUBLIC_ROUTES: Array<{
  path: string;
  verifyVisible: (page: Page) => Promise<void>;
}> = [
  {
    path: "/",
    verifyVisible: async (page) => {
      await expect(page.getByRole("heading", { name: "Login" })).toBeVisible();
      await expect(page.getByPlaceholder("Email or 10-digit mobile number")).toBeVisible();
    },
  },
  {
    path: "/login",
    verifyVisible: async (page) => {
      await expect(page.getByRole("heading", { name: "Login" })).toBeVisible();
      await expect(page.getByPlaceholder("Email or 10-digit mobile number")).toBeVisible();
      await expect(page.getByRole("button", { name: "Continue" })).toBeVisible();
    },
  },
  {
    path: "/register",
    verifyVisible: async (page) => {
      await expect(page.getByRole("tab", { name: "Shipper" })).toBeVisible();
      await expect(page.getByRole("tab", { name: "Vehicle Owner" })).toBeVisible();
    },
  },
  {
    path: "/forgotPassword",
    verifyVisible: async (page) => {
      await expect(page.getByRole("heading", { name: "Password Reset" })).toBeVisible();
      await expect(page.getByPlaceholder("Enter email or mobile number")).toBeVisible();
      await expect(page.getByRole("button", { name: "Next" })).toBeVisible();
    },
  },
  {
    path: "/privacy-policy",
    verifyVisible: async (page) => {
      await expect(page.getByRole("link", { name: "Back to Login" })).toBeVisible();
      await expect(page.locator("h1, h2, h3").first()).toBeVisible();
    },
  },
  {
    path: "/resetPassword",
    verifyVisible: async (page) => {
      await expect(page.getByRole("heading", { name: "Password Reset" })).toBeVisible();
      await expect(page.getByPlaceholder("Email or mobile number")).toBeVisible();
    },
  },
  {
    path: "/setPassword",
    verifyVisible: async (page) => {
      await expect(page.locator("h1, h2, h3").first()).toBeVisible();
      await expect(page.locator("input").first()).toBeVisible();
    },
  },
  {
    path: "/verifyEmail",
    verifyVisible: async (page) => {
      await expect(page.getByRole("heading", { name: "Verify Email" })).toBeVisible();
      await expect(page.locator("input").first()).toBeVisible();
    },
  },
  {
    path: "/verifyNumber",
    verifyVisible: async (page) => {
      await expect(page.getByRole("heading", { name: "Enter Your OTP" })).toBeVisible();
      await expect(page.locator("input").first()).toBeVisible();
    },
  },
  {
    path: "/verifyUsername",
    verifyVisible: async (page) => {
      await expect(page.getByRole("heading", { name: "Verify Username" })).toBeVisible();
      await expect(page.locator("input").first()).toBeVisible();
    },
  },
];

const PROTECTED_ROUTES = [
  "/dashboard",
  "/orders",
  "/vehicle",
  "/settings",
  "/users",
  "/roles",
];

function isHydrationOrConsoleError(type: string, text: string): boolean {
  if (type === "error") return true;
  const lower = text.toLowerCase();
  return (
    lower.includes("hydration") ||
    lower.includes("did not match") ||
    lower.includes("text content does not match") ||
    lower.includes("hydrating")
  );
}

function attachStrictMonitors(page: Page) {
  const pageErrors: string[] = [];
  const consoleIssues: string[] = [];
  const serverErrors: Array<{ url: string; status: number }> = [];

  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });
  page.on("console", (msg) => {
    const type = msg.type();
    const text = msg.text();
    if (isHydrationOrConsoleError(type, text)) {
      consoleIssues.push(`[${type}] ${text}`);
    }
  });
  page.on("response", (res) => {
    if (res.status() >= 500) {
      serverErrors.push({ url: res.url(), status: res.status() });
    }
  });

  return {
    assertClean(contextLabel: string) {
      expect(pageErrors, `pageerror during ${contextLabel}`).toEqual([]);
      expect(consoleIssues, `console.error/hydration during ${contextLabel}`).toEqual([]);
      expect(serverErrors, `>=500 responses during ${contextLabel}`).toEqual([]);
    },
  };
}

test.describe("Rust-live extended verification (live Rust test API)", () => {
  test("health check, standalone static/_next assets, and public /images/* assets return 200", async ({
    page,
    request,
  }) => {
    const monitors = attachStrictMonitors(page);

    const healthRes = await request.get("/api/health");
    expect(healthRes.status()).toBe(200);
    const healthJson = await healthRes.json();
    expect(healthJson.status).toBe("ok");
    expect(healthJson.backendDriver).toBe("rust");

    const logoRes = await request.get("/images/lodbodlogo.png");
    expect(logoRes.status()).toBe(200);
    expect(logoRes.headers()["content-type"]).toMatch(/image\/png/i);

    const staticAssetResponses: Array<{ url: string; status: number }> = [];
    page.on("response", (res) => {
      if (res.url().includes("/_next/static/")) {
        staticAssetResponses.push({ url: res.url(), status: res.status() });
      }
    });

    const loginRes = await page.goto("/login", { waitUntil: "load" });
    expect(loginRes?.status()).toBe(200);
    expect(staticAssetResponses.length).toBeGreaterThan(0);
    for (const asset of staticAssetResponses) {
      expect(asset.status, `Static asset ${asset.url}`).toBe(200);
    }

    monitors.assertClean("standalone assets check");
  });

  test("live Rust reference endpoints return live administrative divisions and structured non-500 responses", async ({
    request,
  }) => {
    for (const kind of ["administrative-divisions", "divisions"]) {
      await expect(async () => {
        const res = await request.get(`/api/bff/reference/${kind}`);
        expect(res.status(), `GET /api/bff/reference/${kind}`).toBe(200);
        const json = await res.json();
        expect(json.success).toBe(true);
        const data = json.data;
        const list = Array.isArray(data)
          ? data
          : data?.items ?? data?.divisions ?? data?.data ?? [];
        expect(Array.isArray(list)).toBe(true);
        expect(list.length).toBeGreaterThan(0);
      }).toPass({ timeout: 25_000, intervals: [500, 1000] });
    }

    for (const kind of ["vehicle-categories", "vehicle-types", "plate-colors"]) {
      const res = await request.get(`/api/bff/reference/${kind}`);
      expect(res.status(), `GET /api/bff/reference/${kind}`).toBeLessThan(500);
      const json = await res.json();
      expect(typeof json.success).toBe("boolean");
    }
  });

  test("unauthenticated protected BFF endpoints fail closed with 401", async ({ request }) => {
    const protectedEndpoints = [
      "/api/bff/auth/session",
      "/api/bff/bootstrap",
      "/api/bff/dashboard",
      "/api/bff/ws-info",
      "/api/bff/proxy/order",
      "/api/bff/proxy/roles",
    ];

    for (const endpoint of protectedEndpoints) {
      const res = await request.get(endpoint);
      expect(res.status(), `Expected 401 for ${endpoint}`).toBe(401);
      const json = await res.json();
      expect(json.success).toBe(false);
    }
  });

  test("POST /api/bff/auth/federate and /api/bff/auth/login handle invalid credentials cleanly against live Rust API (no 500)", async ({
    request,
  }) => {
    const invalidUserRes = await request.post("/api/bff/auth/federate", {
      data: { username: "nonexistent-e2e-probe@lodbod.invalid" },
    });
    expect(invalidUserRes.status()).toBeLessThan(500);
    expect([200, 400, 401, 403, 404]).toContain(invalidUserRes.status());
    const invalidUserJson = await invalidUserRes.json();
    expect(typeof invalidUserJson.success).toBe("boolean");

    const emptyFederateRes = await request.post("/api/bff/auth/federate", {
      data: {},
    });
    expect(emptyFederateRes.status()).toBeLessThan(500);
    expect(emptyFederateRes.status()).toBeGreaterThanOrEqual(400);
    const emptyJson = await emptyFederateRes.json();
    expect(emptyJson.success).toBe(false);

    const invalidLoginRes = await request.post("/api/bff/auth/login", {
      data: {
        username: "nonexistent-e2e-probe@lodbod.invalid",
        password: "WrongPassword123!",
      },
    });
    expect(invalidLoginRes.status()).toBeLessThan(500);
    expect([400, 401, 403]).toContain(invalidLoginRes.status());
    const invalidLoginJson = await invalidLoginRes.json();
    expect(invalidLoginJson.success).toBe(false);
  });

  test("visits '/' and all 9 (public) routes with zero pageerror, console.error, hydration mismatch, or >=500 responses", async ({
    page,
  }) => {
    const monitors = attachStrictMonitors(page);

    for (const route of ALL_PUBLIC_ROUTES) {
      const res = await page.goto(route.path, { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("load");
      expect(res?.status() ?? 0, `HTTP status for ${route.path}`).toBeLessThan(400);
      await route.verifyVisible(page);
    }

    // Interactive form controls check on /login
    await page.goto("/login", { waitUntil: "load" });
    const loginInput = page.getByPlaceholder("Email or 10-digit mobile number");
    await loginInput.fill("probe@example.com");
    await expect(loginInput).toHaveValue("probe@example.com");
    await expect(page.getByRole("link", { name: /Forgot Password/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /Sign up as Shipper/i })).toBeVisible();

    // Interactive tab switch & form controls on /register
    await page.goto("/register", { waitUntil: "load" });
    await expect(page.getByText("Register as a shipper with your details below.")).toBeVisible();
    await expect(async () => {
      await page.getByRole("tab", { name: "Vehicle Owner" }).click();
      await expect(page).toHaveURL(/userType=vehicle-owner/, { timeout: 2000 });
    }).toPass({ timeout: 15_000 });
    await expect(page.getByText("Register as a vehicle owner with your details below.")).toBeVisible();
    await expect(page.locator("input").first()).toBeVisible();

    // Interactive form validation & controls on /forgotPassword
    await page.goto("/forgotPassword", { waitUntil: "load" });
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.locator(".ant-form-item-explain-error").first()).toBeVisible();
    await expect(page.getByRole("link", { name: /Back to Login/i })).toBeVisible();

    monitors.assertClean("all public routes and interactive forms");
  });

  test("protected routes redirect unauthenticated users and reject forged lodbod_session cookies without redirect loops", async ({
    page,
    context,
  }) => {
    const monitors = attachStrictMonitors(page);

    // 1. Unauthenticated access must redirect to /login?next=...
    await context.clearCookies();
    for (const route of PROTECTED_ROUTES) {
      await page.goto(route, { waitUntil: "domcontentloaded" });
      await page.waitForURL((u) => u.pathname === "/login");
      const parsed = new URL(page.url());
      expect(parsed.pathname).toBe("/login");
      expect(parsed.searchParams.get("next")).toBe(route);
      await expect(page.getByRole("heading", { name: "Login" })).toBeVisible();
    }

    // 2. Forged lodbod_session cookie on /login & / must render Login cleanly with zero loops
    await context.addCookies([
      {
        name: "lodbod_session",
        value: "rustforged12345.invalidsignature",
        domain: "127.0.0.1",
        path: "/",
      },
    ]);
    const loginRes = await page.goto("/login", { waitUntil: "load" });
    expect(loginRes?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Login" })).toBeVisible();

    // 3. Forged lodbod_session cookie on protected portal routes must clear cookie and land on /login (or non-portal 404) with zero redirect loops
    for (const route of ["/orders", "/vehicle", "/settings", "/users", "/roles"]) {
      await context.addCookies([
        {
          name: "lodbod_session",
          value: "rustforged12345.invalidsignature",
          domain: "127.0.0.1",
          path: "/",
        },
      ]);
      let redirectCount = 0;
      const onRes = (res: { status: () => number }) => {
        if (res.status() >= 300 && res.status() < 400 && res.status() !== 304) {
          redirectCount += 1;
        }
      };
      page.on("response", onRes);
      const res = await page.goto(route, { waitUntil: "load" });
      page.off("response", onRes);

      expect(res?.status() ?? 0, `Final status after forged cookie on ${route}`).toBeLessThan(400);
      expect(redirectCount, `Bounded redirects on forged cookie ${route}`).toBeLessThanOrEqual(2);
      await expect(page.getByRole("heading", { name: "Login" })).toBeVisible();
    }

    monitors.assertClean("protected routes & forged cookie checks");
  });
});
