import { randomBytes } from "node:crypto";
import { test, expect } from "@playwright/test";
import { staffEmail, staffSignIn } from "./e2e/support.js";

test("staff signs in, navigates the dashboard on a phone and signs out", async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto("/admin/login");
  await page.getByLabel("Email or mobile number").fill(staffEmail);
  const password = page.getByLabel("Password", { exact: true });
  await password.fill(process.env.E2E_STAFF_PASSWORD);
  await expect(password).toHaveAttribute("type", "password");
  await password.press("Tab");
  const toggle = page.getByRole("button", { name: "Show password" });
  await expect(toggle).toBeFocused();
  await toggle.press("Space");
  await expect(password).toHaveAttribute("type", "text");
  const hide = page.getByRole("button", { name: "Hide password" });
  await expect(hide).toBeFocused();
  await hide.press("Enter");
  await expect(password).toHaveAttribute("type", "password");
  await expect(password).toHaveValue(process.env.E2E_STAFF_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/admin/dashboard");
  await expect(page.getByText("Total bookings", { exact: true })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Staff navigation" });
  for (const [name, slug] of [["Bookings", "bookings"], ["Payments", "payments"], ["Enquiries", "enquiries"], ["Registered guests", "users"], ["Account", "account"]]) {
    await nav.getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL("/admin/" + slug);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(412);
  }
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/admin/account");
  await expect(page).toHaveURL(/\/admin\/login/);
});

test("staff adds, reprices, hides and deletes disposable inventory", async ({ page }) => {
  await staffSignIn(page.request);
  await page.goto("/admin/rooms");
  await page.getByText("Add a room", { exact: true }).click();
  const number = "QA-" + randomBytes(4).toString("hex");
  const add = page.locator("details").filter({ hasText: "Add a room" });
  await add.getByLabel("Room number").fill(number);
  await add.getByLabel("Price in rupees per night").fill("625");
  await add.getByRole("button", { name: "Add room" }).click();
  await expect(add.getByRole("status")).toHaveText("Room saved.");
  const room = page.locator("details").filter({ hasText: "Room " + number });
  await room.locator("summary").click();
  await room.getByLabel("Price in rupees per night").fill("675");
  await room.getByLabel("Visible for booking").uncheck();
  await room.getByRole("button", { name: "Save room" }).click();
  await expect(room.locator("summary")).toContainText("₹675");
  await expect(room.locator("summary")).toContainText("Hidden");
  const { rooms } = await (await page.request.get("/api/rooms")).json();
  expect(rooms.some((item) => item.number === number)).toBe(false);
  page.once("dialog", (dialog) => dialog.accept());
  await room.getByRole("button", { name: "Delete room" }).click();
  await expect(room).toHaveCount(0);
});
