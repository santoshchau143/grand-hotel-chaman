import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { hotelDate } from "./support.js";

export async function bookingInput(request, guest, { offset = 1, type = "AC Room" } = {}) {
  const checkIn = hotelDate(offset);
  const checkOut = hotelDate(offset + 2);
  const response = await request.get("/api/rooms", { params: { checkIn, checkOut } });
  expect(response.status()).toBe(200);
  const { rooms } = await response.json();
  const picked = rooms.find((room) => room.type === type);
  expect(Boolean(picked), "an isolated room is available for the dates").toBe(true);
  return { checkIn, checkOut, guests: 2, name: guest.name, phone: guest.phone, notes: "Automated testing",
    rooms: [{ id: picked._id, expectedPrice: picked.price }], requestKey: randomUUID(), checkoutKey: randomUUID(),
  };
}

export async function openCheckout(page, guest, offset = 1) {
  await page.goto("/booking");
  await page.getByLabel("Check-in", { exact: true }).fill(hotelDate(offset));
  await page.getByLabel("Check-out", { exact: true }).fill(hotelDate(offset + 2));
  await page.getByLabel("Room type").selectOption("AC Room");
  await page.getByLabel("Total guests").fill("2");
  await page.getByRole("button", { name: "Check availability" }).click();
  await expect(page.getByRole("checkbox").first()).toBeChecked();
  await expect(page.getByLabel("Phone number")).toHaveValue("+91" + guest.phone);
  await page.getByLabel(/Special request/).fill("Automated testing");
  await page.getByRole("button", { name: "Review booking" }).click();
  await expect(page).toHaveURL("/checkout");
}
