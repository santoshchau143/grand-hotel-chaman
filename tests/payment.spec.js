import { createHmac } from "node:crypto";
import { test, expect } from "@playwright/test";
import { bookingInput, openCheckout } from "./e2e/booking.js";
import { register, staffSignIn, withDatabase } from "./e2e/support.js";

async function webhook(request, event, payment, valid = true) {
  const data = JSON.stringify({ event, payload: { payment: { entity: payment } } });
  const signature = valid ? createHmac("sha256", process.env.E2E_WEBHOOK_SECRET).update(data).digest("hex") : "0".repeat(64);
  return request.post("/api/payment/webhook", { data, headers: { "x-razorpay-signature": signature, "content-type": "application/json" } });
}

for (const [method, offset] of [["upi", 15], ["netbanking", 19]]) {
  test(method + " validates and settles its isolated Razorpay order once", async ({ request }) => {
    const guest = await register(request);
    const input = await bookingInput(request, guest, { offset });
    const response = await request.post("/api/payment/create-order", { data: { ...input, method } });
    expect(response.status()).toBe(200);
    const { orderId, amount, receipt } = await response.json();
    expect(amount).toBe(300000);
    const payment = { id: "pay_" + method + orderId.slice(6), order_id: orderId, amount, currency: "INR", method, status: "captured" };
    expect((await request.post("/api/payment/verify", { data: {
      razorpay_order_id: orderId, razorpay_payment_id: payment.id, razorpay_signature: "0".repeat(64),
    } })).status()).toBe(403);
    expect((await webhook(request, "payment.captured", payment, false)).status()).toBe(403);
    expect((await webhook(request, "payment.failed", { ...payment, status: "failed" })).status()).toBe(200);
    await withDatabase(async (db) => {
      const booking = await db.collection("bookings").findOne({ orderId });
      expect(booking.paymentStatus).toBe("Failed");
    });
    const signature = createHmac("sha256", process.env.E2E_RAZORPAY_SECRET).update(orderId + "|" + payment.id).digest("hex");
    expect((await request.post("/api/payment/verify", { data: {
      razorpay_order_id: orderId, razorpay_payment_id: payment.id, razorpay_signature: signature,
    } })).status()).toBe(200);
    expect((await webhook(request, "payment.captured", payment)).status()).toBe(200);
    expect((await webhook(request, "payment.captured", payment)).status()).toBe(200);
    await withDatabase(async (db) => {
      const booking = await db.collection("bookings").findOne({ orderId });
      expect(booking.status).toBe("Confirmed");
      expect(booking.paymentStatus).toBe("Paid");
      expect(await db.collection("payments").countDocuments({ orderId })).toBe(1);
    });
    expect(await (await request.get(receipt)).text()).toContain("Booking confirmed");
  });
}

test("dismissing a Razorpay checkout lets the guest switch to Pay at Counter", async ({ page, browser }) => {
  const guest = await register(page.request);
  await page.route("https://checkout.razorpay.com/v1/checkout.js", (route) => route.fulfill({
    contentType: "application/javascript",
    body: `window.Razorpay = class {
      constructor(options) { this.options = options; }
      on() {}
      open() {
        window.testRazorpayPrefill = this.options.prefill;
        this.options.modal.ondismiss();
      }
    };`,
  }));
  await openCheckout(page, guest, 23);
  await page.getByRole("radio", { name: /UPI/i }).check();
  await page.getByRole("button", { name: /via Razorpay/ }).click();
  await expect(page.getByRole("link", { name: "View payment status" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.testRazorpayPrefill)).toEqual({ name: guest.name, contact: "+91" + guest.phone });
  await page.getByRole("radio", { name: /Pay at Counter/ }).check();
  await page.getByRole("button", { name: "Confirm booking" }).click();
  await expect(page).toHaveURL(/booking-success/);
  const context = await browser.newContext();
  try {
    await staffSignIn(context.request);
    const staff = await context.newPage();
    await staff.goto("/admin/payments");
    const row = staff.getByRole("row").filter({ hasText: guest.name });
    await row.getByRole("button", { name: "Mark paid" }).click();
    await expect(row.getByText("Paid", { exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});
