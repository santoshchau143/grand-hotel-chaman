import { test, expect } from "@playwright/test";
import { hotelDate, register, staffSignIn, withDatabase } from "./e2e/support.js";

test("guest submits service enquiries and staff sees and records a response", async ({ page, browser }) => {
  const guest = await register(page.request);
  const events = ["Marriage Party", "Birthday Party", "Conference Hall", "Restaurant"];
  for (const eventType of events) {
    await page.goto("/contact?event=" + encodeURIComponent(eventType));
    await expect(page.getByLabel("Hotel service")).toHaveValue(eventType);
    await page.getByLabel("Full name").fill(guest.name);
    await page.getByLabel("Phone number").fill(guest.phone);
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

test("enquiry requires valid contact details and a signed-in guest", async ({ request }) => {
  const input = { name: "Test Guest", eventType: "Birthday Party", phone: "9000000112", eventDate: hotelDate(10) };
  expect((await request.post("/api/enquiries", { data: input })).status()).toBe(401);
  await register(request);
  for (const invalid of [{ phone: "123" }, { name: "" }, { eventType: "" }, { eventDate: "2000-01-01" }]) {
    expect((await request.post("/api/enquiries", { data: { ...input, ...invalid } })).status()).toBe(400);
  }
});
