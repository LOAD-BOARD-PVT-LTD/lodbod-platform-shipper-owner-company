import { expect, test, type Page } from "@playwright/test";

const PUBLIC_CRAWL_ROUTES = [
  "/verifyEmail",
  "/register",
  "/privacy-policy",
];

const PORTAL_CRAWL_ROUTES = [
  "/GPS-report",
  "/vehicle-Checklist-report",
  "/orders",
  "/orders/create",
  "/orders/create/csv",
  "/order",
  "/contract",
  "/digital-contract",
  "/edit/fixed-vehicle-contract",
  "/vehicle",
  "/trip",
  "/live-tracking",
  "/shipment-tracking",
  "/tqms-pending-vehicle-all",
  "/users",
  "/roles",
  "/subscriptions",
  "/point-report",
  "/promotions",
  "/customized-notifications-shipper",
  "/settings",
];

async function loginAsAdmin(page: Page) {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.getByPlaceholder("Email or 10-digit mobile number").fill("admin@lodbod.test");
  await page.getByRole("button", { name: "Continue" }).click();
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

  test("crawls all representative portal routes (including mixed-case) with zero errors and < 3000ms load time", async ({
    page,
  }) => {
    await loginAsAdmin(page);

    const timings: Record<string, number> = {};
    for (const route of PORTAL_CRAWL_ROUTES) {
      timings[route] = Math.round(await visitAndAssertHealthy(page, route));
    }
    console.log("[PERF] Portal route load timings (ms):", JSON.stringify(timings));
  });

  test("interactive /orders/create wizard progresses through Step 1 -> Step 2 -> Step 3", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await loginAsAdmin(page);
    await page.goto("/orders/create", { waitUntil: "load" });
    await page.waitForLoadState("networkidle");

    await expect(page.getByText("Step 1: Shipment Materials, Nature & Weight")).toBeVisible();
    await expect(async () => {
      await page.getByRole("button", { name: "Next: Pickup & Delivery" }).click();
      await expect(
        page.getByText("Step 2: Pickup & Delivery Locations, Dates & Contacts")
      ).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 15_000 });

    const nameInputs = page.getByPlaceholder("Full name");
    const phoneInputs = page.getByPlaceholder("98XXXXXXXX");
    await nameInputs.nth(0).fill("Sita Shrestha");
    await phoneInputs.nth(0).fill("9801000002");
    await nameInputs.nth(1).fill("Ramesh Gurung");
    await phoneInputs.nth(1).fill("9801000003");

    await page.getByRole("button", { name: "Next: Vehicle Specifications" }).click();

    await expect(page.getByText("Step 3: Vehicle Specifications & Offer Price")).toBeVisible();
    await expect(page.getByText("Estimated Price & Order Summary")).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test("interactive /live-tracking renders map canvas and vehicle telemetry", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await loginAsAdmin(page);
    await page.goto("/live-tracking", { waitUntil: "load" });

    await expect(page.getByRole("heading", { name: "Live Fleet Tracking" })).toBeVisible();
    await expect(page.locator(".leaflet-container")).toBeVisible();
    await expect(page.getByText("Live Telemetry Panel")).toBeVisible();
    await expect(page.getByText("Ma Pra-03-001-Kha-4821").first()).toBeVisible();
    await expect(page.getByText("Current Speed")).toBeVisible();

    expect(pageErrors).toEqual([]);
  });
});
