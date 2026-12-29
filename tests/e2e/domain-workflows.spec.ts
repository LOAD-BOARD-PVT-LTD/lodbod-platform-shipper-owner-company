import { expect, test, type BrowserContext, type Page } from "@playwright/test";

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

async function loginAs(
  page: Page,
  context: BrowserContext,
  email: string,
  password = "Password123!"
) {
  await context.clearCookies();
  await page.goto("/login", { waitUntil: "load" });
  const usernameInput = page.getByPlaceholder("Email or 10-digit mobile number");
  await expect(usernameInput).toBeVisible();
  await usernameInput.fill(email);

  const passwordInput = page.getByPlaceholder("Enter your password");
  await expect(async () => {
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(passwordInput).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });

  await passwordInput.fill(password);
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.waitForURL((u) => u.pathname === "/");
  await page.waitForLoadState("load");
}

test.describe("Multi-domain interactive browser workflows (Mock BFF mode)", () => {
  test("Domains 1 & 7: Users, Roles permissions matrix, Shippers, Owners, Drivers, Approvals, Deletions, Blocked & RBAC", async ({
    page,
    context,
  }) => {
    const monitors = attachStrictMonitors(page);
    await loginAs(page, context, "admin@lodbod.test");

    // /users: switch Platform Users <-> Staff Users tabs
    await page.goto("/users", { waitUntil: "load" });
    await expect(page.getByRole("tab", { name: "Platform Users" })).toBeVisible();
    await page.getByRole("tab", { name: "Staff Users" }).click();
    await expect(page.getByRole("tab", { name: "Staff Users", selected: true })).toBeVisible();
    await page.getByRole("tab", { name: "Platform Users" }).click();
    await expect(page.getByRole("tab", { name: "Platform Users", selected: true })).toBeVisible();

    // /roles: open role permissions matrix via View button and check /roles/create
    await page.goto("/roles", { waitUntil: "load" });
    await expect(page.getByRole("tab", { name: "Platform Roles" })).toBeVisible();
    await page.getByRole("tab", { name: "Shipper Roles" }).click();
    await expect(page.getByRole("tab", { name: "Shipper Roles", selected: true })).toBeVisible();
    await page.getByRole("tab", { name: "Platform Roles" }).click();

    const viewRoleBtn = page.getByRole("button", { name: /View/i }).first();
    if ((await viewRoleBtn.count()) > 0) {
      await viewRoleBtn.click();
      await page.waitForURL(/\/roles\/permissions\/\d+/);
      await expect(page.locator("input[type='checkbox']").first()).toBeVisible();
    }

    await page.goto("/roles/create", { waitUntil: "load" });
    await expect(page.locator("form").first()).toBeVisible();

    // Remaining Domain 7 pages
    for (const route of [
      "/shipper",
      "/vehicle-owner",
      "/driver",
      "/awaiting-account-approval",
      "/user-delete-request-report",
      "/blocked-user-report",
      "/profile",
    ]) {
      const res = await page.goto(route, { waitUntil: "load" });
      expect(res?.status() ?? 0, `Status for ${route}`).toBeLessThan(400);
      await expect(page.locator("h1, h2, h3, h4, .ant-typography").first()).toBeVisible();
    }

    // RBAC restriction check for non-admin user (Shipper)
    await loginAs(page, context, "shipper@lodbod.test");
    await page.goto("/roles", { waitUntil: "load" });
    await expect(page.getByText("Access Restricted")).toBeVisible();
    await expect(page.locator("table tbody tr")).toHaveCount(0);

    await page.goto("/settings?tab=transactionFee", { waitUntil: "load" });
    await expect(page.getByText("Access Restricted")).toBeVisible();

    monitors.assertClean("Domains 1 & 7 workflow");
  });

  test("Domain 3: Dashboard KPIs, summary tables, Live Tracking & Shipment Tracking Leaflet maps", async ({
    page,
    context,
  }) => {
    const monitors = attachStrictMonitors(page);
    await loginAs(page, context, "admin@lodbod.test");

    await expect(page.getByText("Active Shippers")).toBeVisible();
    for (const heading of [
      "Vehicle Owner Details",
      "Trip Details",
      "Shippers Details",
      "Driver Details",
    ]) {
      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    }

    await page.goto("/live-tracking", { waitUntil: "load" });
    await expect(page.getByRole("heading", { name: "Live Fleet Tracking" })).toBeVisible();
    await expect(page.locator(".leaflet-container")).toBeVisible();
    await expect(page.getByText("Live Telemetry Details")).toBeVisible();

    await page.goto("/shipment-tracking", { waitUntil: "load" });
    await expect(page.locator("h1, h2, h3, h4").first()).toBeVisible();
    await expect(page.locator(".leaflet-container").first()).toBeVisible();

    monitors.assertClean("Domain 3 workflow");
  });

  test("Domain 4: Orders, Bid Requests, 3-step Wizard, Table Entry, CSV Upload, Cancel/Comparison/History/Expired", async ({
    page,
    context,
  }) => {
    const monitors = attachStrictMonitors(page);
    await loginAs(page, context, "admin@lodbod.test");

    // /order tabs
    await page.goto("/order", { waitUntil: "load" });
    for (const tabName of [
      "New Orders",
      "Orders in Progress",
      "Completed Orders",
      "Cancelled Orders",
    ]) {
      const tab = page.getByRole("tab", { name: tabName });
      await expect(tab).toBeVisible();
      await tab.click();
    }

    // /orders tabs
    await page.goto("/orders", { waitUntil: "load" });
    for (const tabName of [
      "New Requests",
      "Accepted Requests",
      "Approval Pending",
      "Request Drafts",
    ]) {
      const tab = page.getByRole("tab", { name: tabName });
      await expect(tab).toBeVisible();
      await tab.click();
    }

    // /orders/create wizard step transitions
    await page.goto("/orders/create", { waitUntil: "load" });
    await page.waitForLoadState("networkidle");
    await expect(page.getByText("Shipment Details").first()).toBeVisible();
    const shipperSelect = page.locator(".ant-select-selector").first();
    const visibleOption = page
      .locator(".ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option")
      .first();
    await expect(async () => {
      await shipperSelect.click();
      await expect(visibleOption).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 15_000 });
    await visibleOption.click();
    await page.getByPlaceholder("Full name").nth(0).fill("Sita Shrestha");
    await page.getByPlaceholder("98XXXXXXXX").nth(0).fill("9801000002");
    await page.getByPlaceholder("Full name").nth(1).fill("Ramesh Gurung");
    await page.getByPlaceholder("98XXXXXXXX").nth(1).fill("9801000003");
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByText(/Total Weight: \d+ out of \d+/)).toBeVisible();

    // /orders/create/table & /orders/create/csv
    await page.goto("/orders/create/table", { waitUntil: "load" });
    await expect(page.locator("table").first()).toBeVisible();

    await page.goto("/orders/create/csv", { waitUntil: "load" });
    await expect(page.locator(".ant-upload-drag").first()).toBeVisible();

    // /order-cancel, bid-requests, bid comparison, history, expired
    for (const route of [
      "/order-cancel",
      "/orders/bid-requests",
      "/orders/bid-requests/802",
      "/orders/history/901",
      "/orders/expired-request/802",
    ]) {
      const res = await page.goto(route, { waitUntil: "load" });
      expect(res?.status() ?? 0, `Status for ${route}`).toBeLessThan(400);
      await expect(page.locator("h1, h2, h3, h4, .ant-typography").first()).toBeVisible();
    }

    monitors.assertClean("Domain 4 workflow");
  });

  test("Domain 5: Contracts (Shipper vs Vehicle Owner tabs, Digital, Fixed, Variable) & RichTextEditor", async ({
    page,
    context,
  }) => {
    const monitors = attachStrictMonitors(page);
    await loginAs(page, context, "admin@lodbod.test");

    await page.goto("/contract", { waitUntil: "load" });
    const shipperTab = page.getByRole("tab", { name: /Shipper/i });
    const ownerTab = page.getByRole("tab", { name: /Vehicle Owner/i });
    await expect(shipperTab).toBeVisible();
    await expect(ownerTab).toBeVisible();
    await ownerTab.click();
    await expect(ownerTab).toHaveAttribute("aria-selected", "true");
    await shipperTab.click();
    await expect(shipperTab).toHaveAttribute("aria-selected", "true");

    for (const route of [
      "/digital-contract",
      "/fixed-vehicle-contract",
      "/variable-vehicle-contract",
    ]) {
      const res = await page.goto(route, { waitUntil: "load" });
      expect(res?.status() ?? 0, `Status for ${route}`).toBeLessThan(400);
      await expect(page.locator("h1, h2, h3, h4, .ant-typography").first()).toBeVisible();
    }

    await page.goto("/add/contract/shipper", { waitUntil: "load" });
    await expect(page.getByText("Customize Shipper Contract")).toBeVisible();
    // RichTextEditor mounts dynamically client-side
    await expect(page.locator(".ql-editor, .ql-container").first()).toBeVisible({
      timeout: 15_000,
    });

    monitors.assertClean("Domain 5 workflow");
  });

  test("Domain 6: Fleet (Vehicles, Plate Number Builder PROVINCIAL/ZONAL/EMBOSSED, Categories, Types, Trips, Checkpoints, TQMS)", async ({
    page,
    context,
  }) => {
    const monitors = attachStrictMonitors(page);
    await loginAs(page, context, "admin@lodbod.test");

    await page.goto("/vehicle", { waitUntil: "load" });
    await expect(page.locator("table").first()).toBeVisible();

    await page.goto("/vehicle/create", { waitUntil: "load" });
    await expect(page.getByText("Nepal Plate Number Builder")).toBeVisible();

    // Default PROVINCIAL shows Province input
    await expect(page.getByText("Province", { exact: true }).first()).toBeVisible();

    // Switch Plate type -> ZONAL -> EMBOSSED -> PROVINCIAL
    const plateTypeItem = page.locator(".ant-form-item").filter({ hasText: "Plate type" });
    const plateTypeSelect = plateTypeItem.locator(".ant-select-selector").first();

    await expect(async () => {
      await plateTypeSelect.click();
      await expect(
        page.locator(".ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option").filter({ hasText: "Zonal" }).first()
      ).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 15_000 });
    await page
      .locator(".ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option")
      .filter({ hasText: "Zonal" })
      .first()
      .click();
    await expect(page.getByText("Zonal Code", { exact: true })).toBeVisible();

    await plateTypeSelect.click();
    await page
      .locator(".ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option")
      .filter({ hasText: "Embossed" })
      .first()
      .click();
    await expect(page.getByText("Embossed VAIC", { exact: true })).toBeVisible();

    await plateTypeSelect.click();
    await page
      .locator(".ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option")
      .filter({ hasText: "Provincial" })
      .first()
      .click();
    await expect(page.getByText("Province", { exact: true }).first()).toBeVisible();

    // Remaining Domain 6 fleet & TQMS routes
    for (const route of [
      "/vehicle-category",
      "/vehicle-type",
      "/trip",
      "/completed-trip",
      "/vehicle-shift-requests",
      "/virtual-checkpoint",
      "/tqms-vehicle-owner",
      "/tqms-pending-vehicle-all",
    ]) {
      const res = await page.goto(route, { waitUntil: "load" });
      expect(res?.status() ?? 0, `Status for ${route}`).toBeLessThan(400);
      await expect(page.locator("h1, h2, h3, h4, .ant-typography").first()).toBeVisible();
    }

    monitors.assertClean("Domain 6 workflow");
  });

  test("Domain 8: Subscriptions, Payment Commission, Payment Report, Points, Refunds & Promotions", async ({
    page,
    context,
  }) => {
    const monitors = attachStrictMonitors(page);
    await loginAs(page, context, "admin@lodbod.test");

    await page.goto("/subscriptions", { waitUntil: "load" });
    await expect(page.getByRole("heading", { name: "Vehicle Subscriptions" })).toBeVisible();

    await page.goto("/payment-commission-report", { waitUntil: "load" });
    await expect(page.getByRole("heading", { name: "Payment Commission Report" })).toBeVisible();
    await page.getByRole("tab", { name: "Nepal Pay" }).click();
    await expect(page.getByRole("tab", { name: "Nepal Pay", selected: true })).toBeVisible();

    await page.goto("/payment-report", { waitUntil: "load" });
    await expect(page.getByRole("heading", { name: "Payment Report" })).toBeVisible();
    await page.getByRole("tab", { name: "Transaction Payment" }).click();
    await expect(page.getByRole("tab", { name: "Transaction Payment", selected: true })).toBeVisible();

    await page.goto("/point-report", { waitUntil: "load" });
    await expect(page.getByRole("heading", { name: "Points" })).toBeVisible();

    await page.goto("/refund-request", { waitUntil: "load" });
    await expect(page.getByRole("heading", { name: "Refund Request" })).toBeVisible();
    await page.getByRole("tab", { name: "Subscription Cancellation Refund" }).click();

    await page.goto("/promotions", { waitUntil: "load" });
    await expect(page.locator("h1, h2, h3, h4, .ant-typography").first()).toBeVisible();

    monitors.assertClean("Domain 8 workflow");
  });

  test("Domain 9: Content, Notification template tags, Reports CSV export, Shipment Calendar & Settings 17-tab hub", async ({
    page,
    context,
  }) => {
    const monitors = attachStrictMonitors(page);
    await loginAs(page, context, "admin@lodbod.test");

    await page.goto("/tutorial-content", { waitUntil: "load" });
    await expect(page.locator("h1, h2, h3, h4").first()).toBeVisible();

    await page.goto("/promotional-content", { waitUntil: "load" });
    await expect(page.locator("h1, h2, h3, h4").first()).toBeVisible();

    // Notifications template tag insertion
    await page.goto("/customized-notifications-shipper", { waitUntil: "load" });
    const textarea = page.locator("textarea").first();
    await expect(textarea).toBeVisible();
    const beforeVal = await textarea.inputValue();
    const tagChip = page.locator(".ant-tag").filter({ hasText: /orderCode|carrierName|bidAmount/ }).first();
    await expect(tagChip).toBeVisible();
    const tagText = (await tagChip.textContent())?.trim() ?? "";
    await tagChip.click();
    const afterVal = await textarea.inputValue();
    expect(afterVal.length).toBeGreaterThan(beforeVal.length);
    if (tagText) {
      expect(afterVal).toContain(tagText.replace(/^\+?\s*/, ""));
    }

    // Reports & CSV export trigger
    await page.goto("/audit-log-report", { waitUntil: "load" });
    await expect(page.getByRole("heading", { name: "Audit Report" })).toBeVisible();

    await page.goto("/gps-summary-report", { waitUntil: "load" });
    await expect(page.getByRole("heading", { name: "Summary Report" })).toBeVisible();
    await expect(page.getByText("Ma Pra-03-001-Kha-4821")).toBeVisible();
    const exportBtn = page.getByRole("button", { name: /Export CSV/i });
    await expect(exportBtn).toBeVisible();
    await exportBtn.click();
    await expect(page.getByText("CSV report downloaded.")).toBeVisible();

    await page.goto("/shipment-calender", { waitUntil: "load" });
    await expect(page.locator(".ant-picker-calendar").first()).toBeVisible();

    // Settings 17-tab hub
    await page.goto("/settings", { waitUntil: "load" });
    const expectedSettingsTabs = [
      "My Profile",
      "Password",
      "Vehicle Type Config",
      "Vehicle Status Config",
      "Generate Hash",
      "Speed",
      "Transaction Fee",
      "Estimated Price",
      "Notification Schedule",
      "Subscription Plans",
      "Order Matching Criteria",
      "Cancellation Policy",
      "Payment Commission",
      "Privacy Policy",
      "FAQ",
      "Social Media",
      "Customer Support",
    ];
    for (const tabLabel of expectedSettingsTabs) {
      await expect(page.getByRole("tab", { name: tabLabel, exact: true })).toBeVisible();
    }

    for (const clickTab of [
      "Vehicle Type Config",
      "Transaction Fee",
      "Cancellation Policy",
      "FAQ",
      "Social Media",
      "Customer Support",
    ]) {
      await page.getByRole("tab", { name: clickTab, exact: true }).click();
      await expect(
        page.getByRole("tab", { name: clickTab, exact: true, selected: true })
      ).toBeVisible();
    }

    monitors.assertClean("Domain 9 workflow");
  });

  test("Domain 10: Nepali AD/BS date toggle interaction converts dates cleanly in browser without hydration errors", async ({
    page,
    context,
  }) => {
    const monitors = attachStrictMonitors(page);
    await loginAs(page, context, "admin@lodbod.test");

    await page.goto("/vehicle/create", { waitUntil: "load" });
    const bsSegment = page.locator(".ant-segmented-item").filter({ hasText: /^BS$/ }).first();
    const adSegment = page.locator(".ant-segmented-item").filter({ hasText: /^AD$/ }).first();
    await expect(bsSegment).toBeVisible();

    await bsSegment.click();
    const bsInput = page.getByPlaceholder(/BS Date/i).first();
    await expect(bsInput).toBeVisible();
    await bsInput.fill("2083-09-10");
    await expect(page.getByText(/AD:\s*2026-12-25/)).toBeVisible();

    await adSegment.click();
    await expect(page.getByText(/BS:\s*2083-09-10/)).toBeVisible();

    monitors.assertClean("Domain 10 NepaliDateInput AD/BS workflow");
  });
});
