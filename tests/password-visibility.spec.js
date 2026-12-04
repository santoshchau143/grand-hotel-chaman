import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route("**/*", (route) => ["GET", "HEAD"].includes(route.request().method()) ? route.continue() : route.abort());
});

for (const path of ["/admin/login", "/login", "/register"]) {
  test("password visibility on " + path, async ({ page }) => {
    for (const width of [375, 1280]) {
      await page.setViewportSize({ width, height: 812 });
      await page.goto(path);
      for (const label of path === "/register" ? ["Password", "Confirm password"] : ["Password"]) {
        const field = page.getByLabel(label, { exact: true });
        await expect(field).toHaveAttribute("type", "password");
        await field.fill("visibility-check");
        const show = page.getByRole("button", { name: "Show " + label.toLowerCase(), exact: true });
        await expect(show.locator("svg.lucide-eye")).toBeVisible();
        const fieldBounds = await field.boundingBox();
        const toggleBounds = await show.boundingBox();
        expect(toggleBounds.x).toBeGreaterThan(fieldBounds.x + fieldBounds.width / 2);
        expect(toggleBounds.x + toggleBounds.width).toBeLessThanOrEqual(fieldBounds.x + fieldBounds.width);
        await show.click();
        await expect(field).toHaveAttribute("type", "text");
        const hide = page.getByRole("button", { name: "Hide " + label.toLowerCase(), exact: true });
        await expect(hide.locator("svg.lucide-eye-off")).toBeVisible();
        await hide.click();
        await expect(field).toHaveAttribute("type", "password");
        await expect(field).toHaveValue("visibility-check");
      }
    }
  });
}
