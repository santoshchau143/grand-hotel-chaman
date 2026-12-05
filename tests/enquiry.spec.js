import { test, expect } from "@playwright/test";
import { hotelDate, register, staffSignIn, withDatabase } from "./e2e/support.js";

test("guest submits all service cards and staff sees and records a response", async ({ page, browser }) => {
  const guest = await register(page.request);
  const events = ["Marriage Party", "Birthday Party", "Conference Hall", "Restaurant", "Engagement", "Reception"];
  for (const eventType of events) {
    await page.goto("/services");
    await page.locator(".service-card").filter({ has: page.getByRole("heading", { name: eventType, exact: true }) }).getByRole("link").click();
    await expect(page.getByLabel("Hotel service")).toHaveValue(eventType);
    await expect(page.getByLabel("Full name")).toHaveValue(guest.name);
    await expect(page.getByLabel("Phone number")).toHaveValue("+91" + guest.phone);
    await page.getByLabel("Preferred date").fill(hotelDate(12));
    await page.getByLabel(/Tell us what you need/).fill("Automated testing. 50 guests. New Delhi, India.");
    await page.getByRole("button", { name: "Send enquiry" }).click();
    await expect(page.getByRole("status")).toContainText("Your enquiry was sent");
  }
  await withDatabase(async (db) => {
    const stored = await db.collection("enquiries").find({ name: guest.name }).toArray();
    expect(stored.map((item) => item.eventType).sort()).toEqual([...events].sort());
  });
  const context = await browser.newContext();
  try {
    await staffSignIn(context.request);
    const notification = await context.request.get("/api/admin/notifications");
    expect(notification.status()).toBe(200);
    const { items } = await notification.json();
    expect(items.filter((item) => item.type === "enquiry" && item.description.includes(guest.name))).toHaveLength(events.length);
    const staff = await context.newPage();
    await staff.goto("/admin/enquiries");
    const rows = staff.getByRole("row").filter({ hasText: guest.name });
    await expect(rows).toHaveCount(events.length);
    const birthday = rows.filter({ hasText: "Birthday Party" });
    await birthday.getByText("Record response", { exact: true }).click();
    await birthday.getByLabel("Response summary").fill("Automated staff test response");
    await birthday.getByRole("button", { name: "Save response" }).click();
    await expect(birthday).toContainText("Automated staff test response");
  } finally {
    await context.close();
  }
});

test("selected service persists through guest sign-in", async ({ page }) => {
  const guest = await register(page.request);
  await page.context().clearCookies();
  await page.goto("/");
  await page.locator(".service-card").filter({ hasText: "Engagement" }).getByRole("link").click();
  await page.getByRole("link", { name: "Sign in to send an enquiry" }).click();
  await page.getByLabel(/Mobile number/).fill(guest.phone);
  await page.getByLabel("Password", { exact: true }).fill(guest.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL("/contact?event=Engagement#enquiry");
  await expect(page.getByLabel("Hotel service")).toHaveValue("Engagement");
});

test("an open staff dashboard receives and clears a new enquiry notification", async ({ page, browser }) => {
  const guest = await register(page.request);
  const endpoint = "/api/admin/notifications";
  expect((await page.request.get(endpoint)).status()).toBe(401);

  const context = await browser.newContext();
  try {
    await staffSignIn(context.request);
    const staff = await context.newPage();
    const polling = process.env.NEXT_PUBLIC_STAFF_NOTIFICATION_POLLING === "1";
    if (polling) await staff.clock.install();
    const initial = staff.waitForResponse((response) => new URL(response.url()).pathname === endpoint);
    await staff.goto("/admin/dashboard");
    const first = await initial;
    expect(first.status()).toBe(200);
    expect(new URL(first.url()).search).toBe(polling ? "" : "?stream=1");
    expect(first.headers()["cache-control"]).toContain(polling ? "no-store" : "private");
    if (polling) {
      await first.finished();
      expect((await context.request.get(endpoint + "?stream=1")).status()).toBe(204);
    }
    await staff.getByLabel("Notifications", { exact: true }).click();

    const inserted = await page.request.post("/api/enquiries", { data: {
      name: guest.name, phone: guest.phone, eventType: "Engagement", eventDate: hotelDate(15),
      message: "Notification transport test",
    } });
    expect(inserted.status()).toBe(200);
    if (polling) {
      await staff.bringToFront();
      await staff.clock.fastForward(16_000);
    }
    const notification = staff.locator(".admin-notification-panel li").filter({ hasText: guest.name });
    await expect(notification).toBeVisible();
    await notification.getByRole("button", { name: "Mark as read" }).click();
    await expect(notification).toHaveCount(0);
    expect((await (await context.request.get(endpoint)).json()).items.some((item) =>
      item.description.includes(guest.name))).toBe(false);
  } finally {
    await context.close();
  }
});

test("enquiry requires valid contact details and a signed-in guest", async ({ request }) => {
  const input = { name: "Test Guest", eventType: "Birthday Party", phone: "9000000112", eventDate: hotelDate(10) };
  expect((await request.post("/api/enquiries", { data: input })).status()).toBe(401);
  await register(request);
  for (const invalid of [{ phone: "123" }, { name: "" }, { eventType: "" }, { eventDate: "2000-01-01" }]) {
    expect((await request.post("/api/enquiries", { data: { ...input, ...invalid } })).status()).toBe(400);
  }
});
