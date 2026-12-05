import { test, expect } from "@playwright/test";

export const sizes = [[375, 812], [412, 915], [768, 1024], [1024, 768], [1440, 900], [1920, 1080]];

for (const [width, height] of sizes) {
  test("public pages fit viewport " + width + " × " + height, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const path of ["/", "/rooms", "/services", "/contact", "/login", "/register", "/forgot-password", "/admin/login"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth), { message: path + " fits viewport" }).toBeLessThanOrEqual(width);
    }
    await page.goto("/");
    const columns = (selector) => page.locator(selector).evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(" ").length);
    expect(await columns(".room-grid")).toBe(width < 640 ? 1 : 2);
    expect(await columns(".service-grid")).toBe(width < 640 ? 1 : width < 960 ? 2 : 3);
    const open = page.getByRole("button", { name: "Open menu" });
    if (await open.isVisible()) {
      await open.click();
      await expect(page.getByRole("button", { name: "Close menu" })).toHaveAttribute("aria-expanded", "true");
    }
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Rooms", exact: true }).click();
    await expect(page).toHaveURL("/rooms");
  });
}
