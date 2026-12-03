import { test, expect } from "@playwright/test";
import { examinePage } from "./e2e/support.js";

const publicPages = ["/", "/rooms", "/services", "/contact", "/login", "/register", "/forgot-password", "/admin/login", "/admin/forgot-password"];

for (const path of publicPages) {
  test("loads public page and images " + path, async ({ page }) => {
    await examinePage(page, path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });
}

test("main navigation, logo, booking entry and contact links work", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  for (const [label, href] of [["Rooms", "/rooms"], ["Services", "/services"], ["Contact", "/contact"], ["Home", "/"]]) {
    await nav.getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(href);
  }
  await nav.getByRole("link", { name: "Rooms", exact: true }).click();
  await page.locator("header").getByRole("link", { name: "The Grand Hotel Chaman home" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.locator("footer a[href^='tel:']")).toHaveCount(2);
  await expect(page.locator("footer").getByRole("link", { name: "Staff sign-in" })).toHaveAttribute("href", "/admin/login");
  await page.getByRole("link", { name: "Book your stay", exact: true }).first().click();
  await expect(page).toHaveURL(/\/login[?].*booking/);
});
