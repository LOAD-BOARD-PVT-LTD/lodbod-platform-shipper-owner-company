import { expect, test } from "@playwright/test";

test.describe("Responsive layout, security headers & accessibility landmarks", () => {
  test("mobile viewport (390x844) renders /login and authenticated / without horizontal overflow and exposes landmarks", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    const loginRes = await page.goto("/login", { waitUntil: "domcontentloaded" });
    expect(loginRes?.status()).toBe(200);
    const headers = loginRes?.headers() ?? {};
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["content-security-policy"]).toContain("default-src 'self'");

    await expect(page.getByRole("heading", { name: "Login" })).toBeVisible();
    const loginOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(loginOverflow).toBeLessThanOrEqual(2);

    // Log in as Platform Admin (mock driver)
    await page.getByPlaceholder("Email or 10-digit mobile number").fill("admin@lodbod.test");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByPlaceholder("Enter your password").waitFor({ state: "visible" });
    await page.getByPlaceholder("Enter your password").fill("Password123!");
    await page.getByRole("button", { name: "Sign In" }).click();

    await page.waitForURL((u) => new URL(u).pathname === "/");
    await expect(page.getByText(/Welcome Back/i)).toBeVisible();

    // Landmark & button accessibility checks
    await expect(page.locator("#main-content")).toBeVisible();
    await expect(page.getByRole("button", { name: "Open menu" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Open notifications" })).toBeVisible();

    // Mobile drawer opens and shows Main navigation landmark
    await page.getByRole("button", { name: "Open menu" }).click();
    await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();

    const dashOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(dashOverflow).toBeLessThanOrEqual(2);
  });
});
