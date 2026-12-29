import { expect, test, type Page } from "@playwright/test";

const PUBLIC_CRAWL_ROUTES = [
  "/verifyEmail",
  "/register",
  "/forgotPassword",
  "/privacy-policy",
];

const PORTAL_CRAWL_ROUTES = [
  "/GPS-report",
  "/gps-device-report",
  "/gps-summary-report",
  "/gps-overspeed-report",
  "/audit-log-report",
  "/vehicle-Checklist-report",
  "/orders",
  "/orders/create",
  "/orders/create/table",
  "/orders/create/csv",
  "/orders/details/901",
  "/order",
  "/order-cancel",
  "/contract",
  "/digital-contract",
  "/fixed-vehicle-contract",
  "/variable-vehicle-contract",
  "/edit/fixed-vehicle-contract",
  "/vehicle",
  "/vehicle/create",
  "/vehicle-category",
  "/vehicle-type",
  "/awaiting-approval-vehicle",
  "/edit-requested-vehicle",
  "/rejected-vehicle",
  "/lodbod-pending-vehicle",
  "/trip",
  "/completed-trip",
  "/live-tracking",
  "/shipment-tracking",
  "/tqms-vehicle-owner",
  "/tqms-pending-vehicle-all",
  "/vehicle-owner",
  "/vehicle-shift-requests",
  "/shipper",
  "/users",
  "/driver",
  "/roles",
  "/subscriptions",
  "/awaiting-account-approval",
  "/user-delete-request-report",
  "/virtual-checkpoint",
  "/refund-request",
  "/point-report",
  "/promotions",
  "/tutorial-content",
  "/promotional-content",
  "/customized-notifications-shipper",
  "/vehicle-owner-report",
  "/driver-report",
  "/vehicle-report",
  "/user-log-report",
  "/server-logs-report",
  "/blocked-user-report",
  "/payment-report",
  "/payment-commission-report",
  "/user-profile",
  "/profile",
  "/settings",
];

async function loginAsAdmin(page: Page) {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.getByPlaceholder("Email or 10-digit mobile number").fill("admin@lodbod.test");
  await expect(async () => {
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByPlaceholder("Enter your password")).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
  await page.getByPlaceholder("Enter your password").fill("Password123!");
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.waitForURL((u) => u.pathname === "/");
  await expect(page.getByText("Active Shippers")).toBeVisible();
}

async function visitAndAssertHealthy(page: Page, route: string): Promise<number> {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const serverErrors: Array<{ url: string; status: number }> = [];

  const onPageError = (err: Error) => pageErrors.push(err.message);
  const onConsole = (msg: { type: () => string; text: () => string }) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  };
  const onResponse = (res: { status: () => number; url: () => string }) => {
    if (res.status() >= 500) {
      serverErrors.push({ url: res.url(), status: res.status() });
    }
  };

  page.on("pageerror", onPageError);
  page.on("console", onConsole);
  page.on("response", onResponse);

  const t0 = performance.now();
  const response = await page.goto(route, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("load");
  const loadMs = performance.now() - t0;

  // Allow client effects a brief moment to surface any hydration/runtime errors
  await page.waitForTimeout(150);

  page.off("pageerror", onPageError);
  page.off("console", onConsole);
  page.off("response", onResponse);

  expect(response?.status() ?? 0, `Status for ${route}`).toBeLessThan(400);
  expect(serverErrors, `5xx responses on ${route}`).toEqual([]);
  expect(pageErrors, `pageerror on ${route}`).toEqual([]);
  expect(consoleErrors, `console.error on ${route}`).toEqual([]);
  expect(loadMs, `load time on ${route}`).toBeLessThan(3000);

  return loadMs;
}

test.describe("Domain route crawl & interactive E2E flows", () => {
  test("crawls public routes with zero errors and < 3000ms load time", async ({ page }) => {
    const timings: Record<string, number> = {};
    for (const route of PUBLIC_CRAWL_ROUTES) {
      timings[route] = Math.round(await visitAndAssertHealthy(page, route));
    }
    console.log("[PERF] Public route load timings (ms):", JSON.stringify(timings));
  });

  test("interactive /register tab switch between Shipper and Vehicle Owner works without crash", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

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
    await expect(page.getByText("Register as a shipper with your details below.")).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("crawls all representative & new portal routes with zero errors and < 3000ms load time", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await loginAsAdmin(page);

    const timings: Record<string, number> = {};
    for (const route of PORTAL_CRAWL_ROUTES) {
      timings[route] = Math.round(await visitAndAssertHealthy(page, route));
    }
    console.log("[PERF] Portal route load timings (ms):", JSON.stringify(timings));
  });

  test("interactive /orders/create 3-step wizard (Shipment Details -> Request Details -> Summary)", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await loginAsAdmin(page);
    await page.goto("/orders/create", { waitUntil: "load" });
    await page.waitForLoadState("networkidle");

    await expect(page.getByText("Shipment Details").first()).toBeVisible();
    await expect(page.getByText("Pickup Details")).toBeVisible();
    await expect(page.getByText("Delivery Details")).toBeVisible();

    // Select Shipper (Platform Admin requires shipper selection when list is loaded)
    const shipperSelect = page.locator(".ant-select-selector").first();
    const visibleDropdownOption = page
      .locator(".ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option")
      .first();
    await expect(async () => {
      await shipperSelect.click();
      await expect(visibleDropdownOption).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 15_000 });
    await visibleDropdownOption.click();

    const nameInputs = page.getByPlaceholder("Full name");
    const phoneInputs = page.getByPlaceholder("98XXXXXXXX");
    await nameInputs.nth(0).fill("Sita Shrestha");
    await phoneInputs.nth(0).fill("9801000002");
    await nameInputs.nth(1).fill("Ramesh Gurung");
    await phoneInputs.nth(1).fill("9801000003");

    await expect(async () => {
      await page.getByRole("button", { name: "Next" }).click();
      await expect(page.getByText(/Total Weight: \d+ out of \d+/)).toBeVisible({
        timeout: 3000,
      });
    }).toPass({ timeout: 15_000 });

    await expect(page.getByText("Request Details").first()).toBeVisible();

    await expect(async () => {
      await page.getByRole("button", { name: "Next" }).click();
      await expect(
        page.getByRole("button", { name: "Apply Estimated Fare" })
      ).toBeVisible({ timeout: 3000 });
    }).toPass({ timeout: 15_000 });

    await expect(page.getByText("Summary").first()).toBeVisible();
    await expect(page.getByText("Shipment & Route Overview")).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test("TripListView keeps <Link href='/trip/details/...'> and live table columns", async ({
    page,
  }) => {
    await loginAsAdmin(page);
    await page.goto("/trip", { waitUntil: "load" });

    for (const col of [
      "Vehicle No.",
      "From",
      "To",
      "Order Number",
      "Trip Status",
      "Created on",
      "Created by",
      "Action",
    ]) {
      await expect(page.getByRole("columnheader", { name: col })).toBeVisible();
    }

    const viewLink = page.locator('a[href^="/trip/details/"]').first();
    await expect(viewLink).toBeVisible();
    const href = await viewLink.getAttribute("href");
    expect(href).toMatch(/^\/trip\/details\/\d+$/);

    await viewLink.click();
    await expect(page).toHaveURL(new RegExp(`${href!.replace(/\//g, "\\/")}$`));
    await expect(page.getByText(/Trip TRP-/).first()).toBeVisible();
  });

  test("verifies live parity tabs & columns on /orders, /order, /users, /roles, /gps-*-report, /audit-log-report", async ({
    page,
  }) => {
    await loginAsAdmin(page);

    await page.goto("/orders", { waitUntil: "load" });
    for (const tabName of [
      "New Requests",
      "Accepted Requests",
      "Approval Pending",
      "Request Drafts",
    ]) {
      await expect(page.getByRole("tab", { name: tabName })).toBeVisible();
    }

    await page.goto("/order", { waitUntil: "load" });
    for (const tabName of [
      "New Orders",
      "Orders in Progress",
      "Completed Orders",
      "Cancelled Orders",
    ]) {
      await expect(page.getByRole("tab", { name: tabName })).toBeVisible();
    }

    await page.goto("/users", { waitUntil: "load" });
    await expect(page.getByRole("tab", { name: "Platform Users" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Staff Users" })).toBeVisible();

    await page.goto("/roles", { waitUntil: "load" });
    await expect(page.getByRole("tab", { name: "Platform Roles" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Shipper Roles" })).toBeVisible();

    await page.goto("/gps-device-report", { waitUntil: "load" });
    await expect(page.getByRole("heading", { name: "GPS Device Report" })).toBeVisible();

    await page.goto("/gps-summary-report", { waitUntil: "load" });
    await expect(page.getByRole("heading", { name: "Summary Report" })).toBeVisible();

    await page.goto("/gps-overspeed-report", { waitUntil: "load" });
    await expect(page.getByRole("heading", { name: "Overspeed Report" })).toBeVisible();

    await page.goto("/audit-log-report", { waitUntil: "load" });
    await expect(page.getByRole("heading", { name: "Audit Report" })).toBeVisible();
  });

  test("interactive /live-tracking renders map canvas and vehicle telemetry", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await loginAsAdmin(page);
    await page.goto("/live-tracking", { waitUntil: "load" });

    await expect(page.getByRole("heading", { name: "Live Fleet Tracking" })).toBeVisible();
    await expect(page.locator(".leaflet-container")).toBeVisible();
    await expect(page.getByText("Live Telemetry Details")).toBeVisible();
    await expect(page.getByText("Ma Pra-03-001-Kha-4821").first()).toBeVisible();
    await expect(page.getByText("Speed", { exact: true })).toBeVisible();

    expect(pageErrors).toEqual([]);
  });
});
