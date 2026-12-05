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

test("home catalogue links show the same cards and preserve both room selections", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".room-card")).toHaveCount(2);
  await expect(page.locator(".service-card")).toHaveCount(6);
  await page.getByRole("link", { name: "View All Services" }).click();
  await expect(page).toHaveURL("/services");
  await expect(page.locator(".service-card")).toHaveCount(6);
  await page.goto("/");
  await page.getByRole("link", { name: "View All Rooms" }).click();
  await expect(page).toHaveURL("/rooms");
  await expect(page.locator(".room-card").getByText("Test room amenity")).toBeVisible();
  for (const type of ["AC Room", "Non-AC Room"]) {
    const room = page.locator(".room-card").filter({ has: page.getByRole("heading", { name: type, exact: true }) });
    await expect(room).toContainText(type === "AC Room" ? "₹1,500" : "₹900");
    await room.getByRole("link", { name: "Check availability" }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/login");
    const intended = new URL(page.url()).searchParams.get("next");
    expect(new URL(intended, page.url()).searchParams.get("type")).toBe(type);
    await page.goto("/rooms");
  }
});
