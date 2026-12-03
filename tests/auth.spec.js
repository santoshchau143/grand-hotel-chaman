import { test, expect } from "@playwright/test";
import { register, testGuest, withDatabase } from "./e2e/support.js";

test("guest registers, stays signed in on reload, signs out and signs in with mobile", async ({ page }) => {
  const guest = testGuest();
  await page.goto("/register");
  for (const [key, label] of [["name", "Full name"], ["email", "Email address"], ["phone", "Phone number"],
    ["password", "Password"], ["confirmPassword", "Confirm password"]]) {
    await page.getByLabel(label, { exact: true }).fill(guest[key]);
  }
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/");
  await page.getByRole("link", { name: "My profile" }).click();
  await expect(page).toHaveURL("/profile");
  await page.reload();
  await expect(page.getByText(guest.email, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/my-bookings");
  await expect(page).toHaveURL(/\/login[?]/);
  await page.getByLabel("Email or mobile number").fill(guest.phone);
  await page.getByLabel("Password", { exact: true }).fill("incorrect-test-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.locator("form").getByRole("alert")).toContainText("Invalid sign-in");
  await page.getByLabel("Password", { exact: true }).fill(guest.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL("/my-bookings");
});

test("registration validates contact input, passwords and unique indexes", async ({ request }) => {
  const guest = testGuest();
  for (const invalid of [{ email: "invalid" }, { phone: "12345" },
    { password: "short", confirmPassword: "short" }, { confirmPassword: "does-not-match" }, { name: "" }]) {
    const response = await request.post("/api/guest/register", { data: { ...guest, ...invalid } });
    expect(response.status()).toBe(400);
  }
  await register(request, guest);
  expect((await request.post("/api/guest/register", { data: { ...testGuest(), email: guest.email } })).status()).toBe(409);
  expect((await request.post("/api/guest/register", { data: { ...testGuest(), phone: guest.phone } })).status()).toBe(409);
  await withDatabase(async (db) => {
    const account = await db.collection("guests").findOne({ email: guest.email });
    expect(Boolean(account?.passwordHash?.startsWith("$2b$"))).toBe(true);
    expect(Boolean(account.password)).toBe(false);
    expect(await db.collection("guests").countDocuments({ phone: guest.phone })).toBe(1);
  });
});

test("production-mode guest session cookie is secure, HTTP-only and same-site", async ({ request }) => {
  const response = await request.post("/api/guest/register", { data: testGuest() });
  expect(response.status()).toBe(200);
  const header = response.headers()["set-cookie"] ?? "";
  expect(/;\s*HttpOnly/i.test(header)).toBe(true);
  expect(/;\s*Secure/i.test(header)).toBe(true);
  expect(/;\s*SameSite=Strict/i.test(header)).toBe(true);
});

test("guest session cannot load staff pages or perform staff operations", async ({ page }) => {
  await register(page.request);
  await page.goto("/admin/dashboard");
  await expect(page).toHaveURL(/\/admin\/login/);
  expect((await page.request.get("/api/admin/notifications")).status()).toBe(401);
  expect((await page.request.post("/api/rooms", { data: {} })).status()).toBe(401);
});
