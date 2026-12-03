import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { bookingInput, openCheckout } from "./e2e/booking.js";
import { hotelDate, register, staffSignIn, withDatabase } from "./e2e/support.js";
import mongoose from "mongoose";

test("guest books a room at counter, downloads receipt and sees staff cancellation", async ({ page, browser }) => {
  const guest = await register(page.request);
  await page.setViewportSize({ width: 375, height: 812 });
  await openCheckout(page, guest);
  await expect(page.getByText("₹3,000", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.getByRole("button", { name: "Confirm booking" }).click();
  await expect(page).toHaveURL(/booking-success/);
  await expect(page.getByText("Payment pending", { exact: true })).toBeVisible();
  await expect(page.getByText("Pay at Counter", { exact: true })).toBeVisible();
  const receiptRef = new URL(page.url()).searchParams.get("ref");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download receipt" }).click();
  expect((await download).suggestedFilename()).toMatch(/[.]html$/);
  await page.getByRole("link", { name: "My bookings", exact: true }).last().click();
  await expect(page.getByText(/Confirmed/, { exact: true })).toBeVisible();
  const other = await browser.newContext();
  try {
    await register(other.request);
    expect((await other.request.get("/api/bookings/receipt", { params: { ref: receiptRef } })).status()).toBe(404);
    await staffSignIn(other.request);
    const staff = await other.newPage();
    await staff.goto("/admin/bookings");
    const row = staff.getByRole("row").filter({ hasText: guest.name });
    await expect(row).toBeVisible();
    staff.once("dialog", (dialog) => dialog.accept());
    await row.getByRole("button", { name: "Cancel booking" }).click();
    await expect(row).toContainText("Cancelled");
  } finally {
    await other.close();
  }
  await page.reload();
  await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();
});

test("booking enforces dates, capacity, server pricing and inventory", async ({ request }) => {
  const guest = await register(request);
  const input = await bookingInput(request, guest, { offset: 5 });
  const send = (overrides = {}) => request.post("/api/bookings", { data: { ...input, ...overrides } });
  for (const invalid of [
    { checkIn: "2000-01-01" }, { checkOut: hotelDate(4) }, { checkIn: "not-a-date" },
    { rooms: Array.from({ length: 6 }, () => input.rooms[0]) }, { rooms: [input.rooms[0], input.rooms[0]] },
  ]) expect((await send(invalid)).status()).toBe(400);
  expect((await send({ guests: 3 })).status()).toBe(409);
  expect((await send({ rooms: [{ ...input.rooms[0], expectedPrice: 100 }] })).status()).toBe(409);
  const response = await send();
  expect(response.status()).toBe(200);
  const receipt = (await response.json()).receipt;
  expect((await (await send()).json()).receipt).toBe(receipt);
  expect((await send({ requestKey: randomUUID(), checkoutKey: randomUUID() })).status()).toBe(409);
  const available = await request.get("/api/rooms", { params: { checkIn: input.checkIn, checkOut: input.checkOut } });
  expect((await available.json()).rooms.some((room) => room._id === input.rooms[0].id)).toBe(false);
  await withDatabase(async (db) => {
    const booking = await db.collection("bookings").findOne({ name: guest.name });
    expect(Boolean(booking)).toBe(true);
    expect(booking.amount).toBe(300000);
    expect(await db.collection("bookings").countDocuments({ name: guest.name })).toBe(1);
  });
});

test("a historical stay does not permanently hide a room from undated availability", async ({ request }) => {
  const response = await request.get("/api/rooms");
  const { rooms } = await response.json();
  const room = rooms.find((item) => item.number === "E2E-STANDARD");
  const bookingId = await withDatabase(async (db) => {
    const result = await db.collection("bookings").insertOne({
      requestKey: randomUUID(), token: randomUUID(), room: new mongoose.Types.ObjectId(room._id),
      checkIn: "2000-01-01", checkOut: "2000-01-03", status: "Confirmed", method: "counter",
    });
    return result.insertedId;
  });
  try {
    const refreshed = await (await request.get("/api/rooms")).json();
    expect(refreshed.rooms.some((item) => item._id === room._id)).toBe(true);
  } finally {
    await withDatabase((db) => db.collection("bookings").deleteOne({ _id: bookingId }));
  }
});
