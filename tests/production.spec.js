import { test, expect } from "@playwright/test";
import { examinePage } from "./e2e/support.js";

test.beforeEach(async ({ page }) => {
  await page.route("**/*", (route) => ["GET", "HEAD"].includes(route.request().method()) ? route.continue() : route.abort());
});

for (const path of ["/", "/rooms", "/services", "/contact", "/login", "/register", "/forgot-password", "/admin/login", "/admin/forgot-password"]) {
  test("live read-only page " + path, async ({ page }) => {
    await examinePage(page, path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });
}

test("live public room API and signed-out recovery settings", async ({ request }) => {
  const response = await request.get("/api/rooms");
  expect(response.status()).toBe(200);
  const data = await response.json();
  expect(Array.isArray(data.rooms)).toBe(true);
  expect((await request.get("/recovery-phone", { maxRedirects: 0 })).status()).toBe(307);
});

test("live recovery availability and mobile layout", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const availability = {};
  for (const path of ["/forgot-password", "/admin/forgot-password"]) {
    await page.goto(path);
    const email = page.locator('input[name="delivery"][value="email"]');
    const sms = page.locator('input[name="delivery"][value="sms"]');
    availability[path] = { email: await email.isEnabled(), sms: await sms.isEnabled() };
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  }
  await page.goto("/");
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Rooms", exact: true }).click();
  await expect(page).toHaveURL("/rooms");
  await testInfo.attach("recovery-channel-availability", { body: JSON.stringify(availability, null, 2), contentType: "application/json" });
});
