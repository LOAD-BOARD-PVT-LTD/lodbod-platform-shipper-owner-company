import { expect, test, type Page } from "@playwright/test";

interface RoleLoginCase {
  label: string;
  email: string;
  expectedDashboardText: string;
}

const ROLE_CASES: RoleLoginCase[] = [
  {
    label: "Shipper",
    email: "shipper@lodbod.test",
    expectedDashboardText: "Total Orders",
  },
  {
    label: "Vehicle Owner",
    email: "owner@lodbod.test",
    expectedDashboardText: "Registered Vehicles",
  },
  {
    label: "Platform Admin",
    email: "admin@lodbod.test",
    expectedDashboardText: "Active Shippers",
  },
  {
    label: "Staff",
    email: "staff@lodbod.test",
    expectedDashboardText: "Recent Dispatch Orders",
  },
];

async function performUiLoginAndMeasure(
  page: Page,
  email: string,
  password = "Password123!"
): Promise<{
  loginDurationMs: number;
  refreshCalls: string[];
  profileCalls: string[];
}> {
  const refreshCalls: string[] = [];
  const profileCalls: string[] = [];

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

  const onRequest = (req: { url: () => string }) => {
    const url = req.url();
    if (url.includes("auth/refresh")) {
      refreshCalls.push(url);
    }
    if (url.includes("auth/profile")) {
      profileCalls.push(url);
    }
  };
  page.on("request", onRequest);

  const t0 = performance.now();
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.waitForURL((u) => u.pathname === "/");
  await page.waitForLoadState("load");
  const loginDurationMs = performance.now() - t0;

  // Give client hydration / effects a short settle window to catch any eager refresh/profile calls
  await page.waitForTimeout(300);
  page.off("request", onRequest);

  return { loginDurationMs, refreshCalls, profileCalls };
}

test.describe("Auth, RBAC, and Dashboard initial-render checks", () => {
  test("unauthenticated '/' renders Login while keeping URL at '/'", async ({ page }) => {
    await page.goto("/", { waitUntil: "load" });
    expect(new URL(page.url()).pathname).toBe("/");
    await expect(page.getByRole("heading", { name: "Login" })).toBeVisible();
    await expect(page.getByPlaceholder("Email or 10-digit mobile number")).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue" })).toBeVisible();
  });

  test("unauthenticated '/orders' redirects to '/login?next=%2Forders'", async ({ page }) => {
    await page.goto("/orders", { waitUntil: "domcontentloaded" });
    await page.waitForURL((u) => u.pathname === "/login");
    const parsed = new URL(page.url());
    expect(parsed.pathname).toBe("/login");
    expect(parsed.searchParams.get("next")).toBe("/orders");
  });

  test("authenticated '/login' redirects back to '/'", async ({ page }) => {
    await performUiLoginAndMeasure(page, "shipper@lodbod.test");
    await page.goto("/login", { waitUntil: "domcontentloaded" });
    await page.waitForURL((u) => u.pathname === "/");
    expect(new URL(page.url()).pathname).toBe("/");
  });

  for (const roleCase of ROLE_CASES) {
    test(`${roleCase.label} login completes < 2000ms with zero auth/refresh or duplicate auth/profile calls`, async ({
      page,
      context,
    }) => {
      await context.clearCookies();
      const pageErrors: string[] = [];
      page.on("pageerror", (err) => pageErrors.push(err.message));

      const { loginDurationMs, refreshCalls, profileCalls } = await performUiLoginAndMeasure(
        page,
        roleCase.email
      );

      await expect(
        page.getByText(roleCase.expectedDashboardText, { exact: true })
      ).toBeVisible();

      console.log(
        `[PERF] ${roleCase.label} login + dashboard render: ${loginDurationMs.toFixed(1)}ms`
      );

      expect(loginDurationMs).toBeLessThan(2000);
      expect(refreshCalls).toEqual([]);
      expect(profileCalls.length).toBeLessThanOrEqual(1);
      expect(profileCalls).toEqual([]);
      expect(pageErrors).toEqual([]);

      const cookies = await context.cookies();
      const sessionCookie = cookies.find((c) => c.name === "lodbod_session");
      expect(sessionCookie).toBeDefined();
      expect(Buffer.byteLength(sessionCookie!.value, "utf8")).toBeLessThan(200);
    });
  }

  test("Staff fails closed on admin-only routes (/users, /roles, /settings?tab=transactionFee) and BFF audit/report (403)", async ({
    page,
    context,
  }) => {
    await context.clearCookies();
    await performUiLoginAndMeasure(page, "staff@lodbod.test");

    await expect(page.getByText("Roles and Permissions")).toHaveCount(0);
    await expect(page.getByText("Audit Report")).toHaveCount(0);

    for (const restricted of ["/users", "/roles"]) {
      await page.goto(restricted, { waitUntil: "load" });
      await expect(page.getByText("Access Restricted")).toBeVisible();
      await expect(page.locator("table tbody tr")).toHaveCount(0);
    }

    await page.goto("/settings?tab=transactionFee", { waitUntil: "load" });
    await expect(page.getByText("Access Restricted")).toBeVisible();
    await expect(page.getByRole("tab", { name: "Transaction Fee" })).toHaveCount(0);

    const auditRes = await page.request.get("/api/bff/proxy/audit/report");
    expect(auditRes.status()).toBe(403);
    const auditJson = await auditRes.json();
    expect(auditJson.error?.code).toBe("FORBIDDEN");
  });
});
