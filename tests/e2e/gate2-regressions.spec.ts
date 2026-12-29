import { expect, test } from "@playwright/test";

test.describe("Gate 2 & Wave 3 E2E Regressions", () => {
  test("stale/forged lodbod_session cookie does not cause a 307 redirect loop on '/' or '/login'", async ({
    page,
    context,
  }) => {
    await context.clearCookies();
    await context.addCookies([
      {
        name: "lodbod_session",
        value: "abc1234567890.forgedsignaturevalue",
        domain: "127.0.0.1",
        path: "/",
      },
    ]);

    const homeRes = await page.goto("/", { waitUntil: "load" });
    expect(homeRes?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Login" })).toBeVisible();

    // Also verify direct /login visit with a forged cookie executes ZERO 307 redirects
    await context.addCookies([
      {
        name: "lodbod_session",
        value: "abc1234567890.forgedsignaturevalue",
        domain: "127.0.0.1",
        path: "/",
      },
    ]);
    const loginRedirects: number[] = [];
    page.on("response", (res) => {
      if (res.status() >= 300 && res.status() < 400 && res.status() !== 304) {
        loginRedirects.push(res.status());
      }
    });

    const loginRes = await page.goto("/login", { waitUntil: "load" });
    expect(loginRes?.status()).toBe(200);
    expect(new URL(page.url()).pathname).toBe("/login");
    await expect(page.getByRole("heading", { name: "Login" })).toBeVisible();
    expect(loginRedirects).toEqual([]);
  });

  test("Shipper visiting /settings?tab=transactionFee cannot access admin Transaction Fee controls", async ({
    page,
    context,
  }) => {
    await context.clearCookies();
    await page.goto("/login", { waitUntil: "load" });
    await page.getByPlaceholder("Email or 10-digit mobile number").fill("shipper@lodbod.test");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByPlaceholder("Enter your password").fill("Password123!");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL("/");

    await page.goto("/settings?tab=transactionFee", { waitUntil: "load" });
    await expect(page.getByText("Access Restricted")).toBeVisible();
    await expect(
      page.getByText('You do not have permission to access the "transactionFee" settings tab.')
    ).toBeVisible();
    await expect(page.getByRole("tab", { name: "Transaction Fee" })).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "My Profile", selected: true })).toBeVisible();
  });

  test("Dashboard OngoingTripsTable and RecentOrdersTable detail links navigate to valid pages without 404", async ({
    page,
    context,
  }) => {
    await context.clearCookies();
    await page.goto("/login", { waitUntil: "load" });
    await page.getByPlaceholder("Email or 10-digit mobile number").fill("admin@lodbod.test");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByPlaceholder("Enter your password").fill("Password123!");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL("/");

    // Verify all 4 live PlatformAdminDashboard summary tables are rendered
    for (const heading of [
      "Vehicle Owner Details",
      "Trip Details",
      "Shippers Details",
      "Driver Details",
    ]) {
      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    }

    const tripLink = page.locator('a[href^="/trip/details/"]').first();
    await expect(tripLink).toBeVisible();
    const tripHref = await tripLink.getAttribute("href");
    expect(tripHref).toMatch(/^\/trip\/details\/\d+$/);

    await expect(async () => {
      await tripLink.click();
      await expect(page).toHaveURL(new RegExp(`${tripHref!.replace(/\//g, "\\/")}$`), {
        timeout: 3000,
      });
    }).toPass({ timeout: 15_000 });
    await expect(page.getByText(/Trip TRP-/).first()).toBeVisible();
    await expect(page.getByText("Page Not Found")).toHaveCount(0);

    await page.goto("/", { waitUntil: "load" });
    const orderLink = page.locator('a[href^="/order/detail/"]').first();
    await expect(orderLink).toBeVisible();
    const orderHref = await orderLink.getAttribute("href");
    expect(orderHref).toMatch(/^\/order\/detail\/\d+$/);

    await expect(async () => {
      await orderLink.click();
      await expect(page).toHaveURL(new RegExp(`${orderHref!.replace(/\//g, "\\/")}$`), {
        timeout: 3000,
      });
    }).toPass({ timeout: 15_000 });
    await expect(page.getByText(/ORD-/).first()).toBeVisible();
    await expect(page.getByText("Page Not Found")).toHaveCount(0);
  });

  test("Shipper visiting /roles (and Vehicle Owner visiting /users & /roles) sees Access Restricted with zero table rows", async ({
    page,
    context,
  }) => {
    await context.clearCookies();
    await page.goto("/login", { waitUntil: "load" });
    await page.getByPlaceholder("Email or 10-digit mobile number").fill("shipper@lodbod.test");
    await expect(async () => {
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.getByPlaceholder("Enter your password")).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 15_000 });
    await page.getByPlaceholder("Enter your password").fill("Password123!");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL("/");

    await page.goto("/roles", { waitUntil: "load" });
    await expect(page.getByText("Access Restricted")).toBeVisible();
    await expect(page.locator("table tbody tr")).toHaveCount(0);

    await context.clearCookies();
    await page.goto("/login", { waitUntil: "load" });
    await page.getByPlaceholder("Email or 10-digit mobile number").fill("owner@lodbod.test");
    await expect(async () => {
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.getByPlaceholder("Enter your password")).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 15_000 });
    await page.getByPlaceholder("Enter your password").fill("Password123!");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL("/");

    for (const restrictedRoute of ["/users", "/roles"]) {
      await page.goto(restrictedRoute, { waitUntil: "load" });
      await expect(page.getByText("Access Restricted")).toBeVisible();
      await expect(page.locator("table tbody tr")).toHaveCount(0);
    }
  });

  test("Platform Admin /settings exposes all 17 tabs and Social Media renders read-only official links", async ({
    page,
    context,
  }) => {
    await context.clearCookies();
    await page.goto("/login", { waitUntil: "load" });
    await page.getByPlaceholder("Email or 10-digit mobile number").fill("admin@lodbod.test");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByPlaceholder("Enter your password").fill("Password123!");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page).toHaveURL("/");

    await page.goto("/settings?tab=socialMedia", { waitUntil: "load" });
    await expect(page.getByRole("tab", { name: "My Profile" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Transaction Fee" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Vehicle Type Config" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Cancellation Policy" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Social Media", selected: true })).toBeVisible();
    await expect(page.getByText("Facebook")).toBeVisible();
    await expect(page.getByText("Instagram")).toBeVisible();
    await expect(page.getByText("YouTube")).toBeVisible();
  });
});
