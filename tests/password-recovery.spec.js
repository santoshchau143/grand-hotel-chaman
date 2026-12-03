import { randomBytes } from "node:crypto";
import { test, expect } from "@playwright/test";
import { deliveredCode, recoveryStaffEmail, register, staffSignIn, withDatabase } from "./e2e/support.js";

for (const staff of [false, true]) {
  test((staff ? "staff" : "guest") + " verifies email and mobile and resets password through the UI", async ({ page }) => {
    const role = staff ? "admin" : "guest";
    if (staff) await staffSignIn(page.request, recoveryStaffEmail);
    const account = staff ? { email: recoveryStaffEmail, phone: "9000000104", password: process.env.E2E_STAFF_PASSWORD } : await register(page.request);
    await page.goto(staff ? "/admin/account" : "/recovery-phone");
    for (const [channel, title, destination] of [["email", "Email", account.email], ["sms", "Mobile number", "+91" + account.phone]]) {
      const panel = page.locator(".recovery-contact").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
      await panel.getByLabel("Current password", { exact: true }).fill(account.password);
      await panel.getByRole("button", { name: "Send OTP" }).click();
      const input = panel.getByLabel("Six-digit OTP");
      await input.fill(await deliveredCode(channel, destination, 1));
      await panel.getByRole("button", { name: "Verify OTP" }).click();
      await expect(panel.getByRole("status")).toContainText("verified for password recovery");
    }
    const reset = staff ? "/admin/forgot-password" : "/forgot-password";
    await page.clock.install();
    await page.goto(reset);
    const byPhone = staff;
    const channel = byPhone ? "sms" : "email";
    const destination = byPhone ? "+91" + account.phone : account.email;
    const label = byPhone ? "Mobile number" : "Email address";
    await page.getByRole("radio", { name: label }).check();
    await page.locator('input[name="identifier"]').fill(byPhone ? account.phone : account.email);
    await page.getByRole("button", { name: "Send OTP" }).click();
    const resend = page.getByRole("button", { name: /Resend OTP/ });
    await expect(resend).toBeDisabled();
    const oldCode = await deliveredCode(channel, destination, 2);
    const otp = page.getByLabel("Six-digit OTP");
    await otp.fill(oldCode === "000000" ? "111111" : "000000");
    await page.getByRole("button", { name: "Verify OTP" }).click();
    await expect(page.locator("form").getByRole("alert")).toContainText("invalid or expired");
    await withDatabase(async (db) => {
      const now = new Date(Date.now() - 61_000);
      await db.collection("smslimits").updateMany({}, { $set: { lastRequestAt: now } });
      await db.collection(staff ? "admins" : "guests").updateOne({ email: account.email }, { $set: { "passwordReset.sentAt": now } });
    });
    await page.clock.fastForward(61_000);
    await expect(resend).toBeEnabled();
    await resend.click();
    await otp.fill(await deliveredCode(channel, destination, 3));
    await page.getByRole("button", { name: "Verify OTP" }).click();
    const nextPassword = randomBytes(16).toString("hex");
    await page.getByLabel("New password", { exact: true }).fill(nextPassword);
    await page.getByLabel("Confirm new password", { exact: true }).fill("different-test-password");
    await page.getByRole("button", { name: "Reset password" }).click();
    await expect(page.locator("form").getByRole("alert")).toContainText("do not match");
    await page.getByLabel("Confirm new password", { exact: true }).fill(nextPassword);
    await page.getByRole("button", { name: "Reset password" }).click();
    await expect(page.getByRole("status")).toContainText("Your password was reset");
    await expect(page).toHaveURL((url) => url.pathname === (staff ? "/admin/login" : "/login"), { timeout: 10_000 });
    const login = (password) => page.request.post("/api/" + role + "/login", { data: { identifier: account.email, password } });
    expect((await login(account.password)).status()).toBe(401);
    expect((await login(nextPassword)).status()).toBe(200);
  });
}
