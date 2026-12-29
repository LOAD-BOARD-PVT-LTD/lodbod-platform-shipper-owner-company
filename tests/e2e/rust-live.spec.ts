import { expect, test } from "@playwright/test";

const PUBLIC_RUST_ROUTES = [
  "/login",
  "/register",
  "/register?userType=vehicle-owner",
  "/forgotPassword",
  "/privacy-policy",
];

const OPTIONAL_AUTH_PORTAL_ROUTES = [
  "/",
  "/orders",
  "/orders/create",
  "/orders/create/table",
  "/order",
  "/order-cancel",
  "/vehicle-owner",
  "/vehicle-shift-requests",
  "/trip",
  "/completed-trip",
  "/shipper",
  "/users",
  "/driver",
  "/live-tracking",
  "/roles",
  "/customized-notifications-shipper",
  "/subscriptions",
  "/vehicle",
  "/vehicle/create",
  "/vehicle-category",
  "/vehicle-type",
  "/awaiting-approval-vehicle",
  "/edit-requested-vehicle",
  "/rejected-vehicle",
  "/tqms-vehicle-owner",
  "/tqms-pending-vehicle-all",
  "/lodbod-pending-vehicle",
  "/digital-contract",
  "/contract",
  "/fixed-vehicle-contract",
  "/variable-vehicle-contract",
  "/awaiting-account-approval",
  "/user-delete-request-report",
  "/virtual-checkpoint",
  "/refund-request",
  "/promotions",
  "/tutorial-content",
  "/promotional-content",
  "/gps-device-report",
  "/gps-summary-report",
  "/gps-overspeed-report",
  "/audit-log-report",
  "/vehicle-owner-report",
  "/driver-report",
  "/vehicle-report",
  "/vehicle-Checklist-report",
  "/user-log-report",
  "/server-logs-report",
  "/blocked-user-report",
  "/payment-report",
  "/payment-commission-report",
  "/user-profile",
  "/profile",
  "/settings",
];

test.describe("Rust-live non-destructive verification (honors .env.local)", () => {
  test("GET /api/health reports active rust driver", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.status()).toBe(200);
    const json = await res.json();
    expect(json.status).toBe("ok");
    expect(json.backendDriver).toBe("rust");
  });

  test("GET /api/bff/reference/administrative-divisions relays live Nepal divisions without 500", async ({
    request,
  }) => {
    const res = await request.get("/api/bff/reference/administrative-divisions");
    expect(res.status()).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    const data = json.data;
    const list = Array.isArray(data)
      ? data
      : data?.items ?? data?.divisions ?? data?.data ?? [];
    expect(Array.isArray(list)).toBe(true);
    expect(list.length).toBeGreaterThan(0);
  });

  test("public routes render cleanly with zero pageerror/500 and /register Shipper <-> Vehicle Owner toggle works", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const serverErrors: Array<{ url: string; status: number }> = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("response", (res) => {
      if (res.status() >= 500) {
        serverErrors.push({ url: res.url(), status: res.status() });
      }
    });

    for (const route of PUBLIC_RUST_ROUTES) {
      const res = await page.goto(route, { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("load");
      expect(res?.status() ?? 0, `Status for ${route}`).toBeLessThan(400);
    }

    // Non-destructive interactive /register tab & category switch (never submits)
    await page.goto("/register", { waitUntil: "load" });
    await expect(page.getByText("Register as a shipper with your details below.")).toBeVisible();
    await expect(async () => {
      await page.getByRole("tab", { name: "Vehicle Owner" }).click();
      await expect(page).toHaveURL(/userType=vehicle-owner/, { timeout: 2000 });
    }).toPass({ timeout: 15_000 });
    await expect(
      page.getByText("Register as a vehicle owner with your details below.")
    ).toBeVisible();

    await expect(async () => {
      await page.getByRole("tab", { name: "Shipper" }).click();
      await expect(page).toHaveURL(/userType=shipper/, { timeout: 2000 });
    }).toPass({ timeout: 15_000 });

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });

  test("unauthenticated /orders redirects to /login?next=%2Forders and forged lodbod_session cookie avoids 307 loop", async ({
    page,
    context,
  }) => {
    await context.clearCookies();
    await page.goto("/orders", { waitUntil: "domcontentloaded" });
    await page.waitForURL((u) => u.pathname === "/login");
    const parsed = new URL(page.url());
    expect(parsed.pathname).toBe("/login");
    expect(parsed.searchParams.get("next")).toBe("/orders");

    await context.addCookies([
      {
        name: "lodbod_session",
        value: "rustforged12345.invalidsignature",
        domain: "127.0.0.1",
        path: "/",
      },
    ]);
    const redirects: number[] = [];
    page.on("response", (res) => {
      if (res.status() >= 300 && res.status() < 400 && res.status() !== 304) {
        redirects.push(res.status());
      }
    });
    const loginRes = await page.goto("/login", { waitUntil: "load" });
    expect(loginRes?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Login" })).toBeVisible();
    expect(redirects).toEqual([]);
  });

  test("POST /api/bff/auth/federate relays non-destructively to live Rust API with structured JSON (no 500/502)", async ({
    request,
  }) => {
    for (const username of [
      "superadmin@lodbod.com",
      "admin@lodbod.com",
      "rosni1shrestha@gmail.com",
    ]) {
      const res = await request.post("/api/bff/auth/federate", {
        data: { username },
      });
      expect(res.status(), `Status for federate(${username})`).toBeLessThan(500);
      const json = await res.json();
      expect(typeof json.success).toBe("boolean");
    }
  });

  test("optional authenticated read-only Rust portal crawl when E2E_RUST_USERNAME & E2E_RUST_PASSWORD are provided", async ({
    page,
  }) => {
    const username = process.env.E2E_RUST_USERNAME;
    const password = process.env.E2E_RUST_PASSWORD;
    test.skip(
      !username || !password,
      "E2E_RUST_USERNAME / E2E_RUST_PASSWORD not set for live Rust test backend."
    );

    const pageErrors: string[] = [];
    const serverErrors: Array<{ url: string; status: number }> = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("response", (res) => {
      if (res.status() >= 500) {
        serverErrors.push({ url: res.url(), status: res.status() });
      }
    });

    await page.goto("/login", { waitUntil: "load" });
    await page.getByPlaceholder("Email or 10-digit mobile number").fill(username!);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByPlaceholder("Enter your password").fill(password!);
    await page.getByRole("button", { name: "Sign In" }).click();
    await page.waitForURL((u) => u.pathname === "/");

    for (const route of OPTIONAL_AUTH_PORTAL_ROUTES) {
      const res = await page.goto(route, { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("load");
      expect(res?.status() ?? 0, `Status for ${route}`).toBeLessThan(400);

      // Assert non-empty structural rendering: heading + at least one tab, table header, or form control
      await expect(
        page.locator("h1, h2, h3, h4, .ant-typography").first(),
        `Visible heading on ${route}`
      ).toBeVisible();
      const uiControlsCount = await page
        .locator('[role="tab"], [role="columnheader"], input, select, button')
        .count();
      expect(uiControlsCount, `Interactive/table controls on ${route}`).toBeGreaterThan(0);
    }

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});
