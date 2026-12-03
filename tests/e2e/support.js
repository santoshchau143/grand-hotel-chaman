import { randomBytes, randomInt } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect } from "@playwright/test";
import mongoose from "mongoose";
import { hotelToday, nextDay } from "../../src/lib/hotel.js";

export const staffEmail = "staff@example.test";
export const recoveryStaffEmail = "recovery-staff@example.test";

export function localDatabaseUrl() {
  const uri = new URL(process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27028/?replicaSet=hoteldev&directConnection=true");
  if (uri.protocol !== "mongodb:" || !["127.0.0.1", "localhost", "[::1]"].includes(uri.hostname)) {
    throw new Error("Browser tests require a local MongoDB replica set.");
  }
  return uri;
}

export function testGuest() {
  const id = randomBytes(6).toString("hex");
  const password = randomBytes(16).toString("hex");
  return { name: "Test Guest " + id, email: id + "@example.test",
    phone: "9" + String(randomInt(1_000_000_000)).padStart(9, "0"), password, confirmPassword: password,
  };
}

export function hotelDate(days) {
  let date = hotelToday();
  for (let i = 0; i < days; i++) date = nextDay(date);
  return date;
}

export async function register(request, guest = testGuest()) {
  const response = await request.post("/api/guest/register", { data: guest });
  expect(response.status(), "register synthetic guest").toBe(200);
  return guest;
}

export async function staffSignIn(request, identifier = staffEmail) {
  const response = await request.post("/api/admin/login", { data: { identifier, password: process.env.E2E_STAFF_PASSWORD } });
  expect(response.status(), "sign in synthetic staff").toBe(200);
}

export async function withDatabase(run) {
  const expected = localDatabaseUrl();
  const uri = new URL(process.env.E2E_MONGO_URI);
  if (uri.host !== expected.host || uri.protocol !== expected.protocol || !/^\/hotel_browser_test_[a-f0-9]{16}$/.test(uri.pathname)) {
    throw new Error("Expected the disposable browser-test database.");
  }
  const mongo = new mongoose.mongo.MongoClient(uri.href);
  try {
    await mongo.connect();
    return await run(mongo.db());
  } finally {
    await mongo.close();
  }
}

export async function deliveredCode(channel, destination, count) {
  let code;
  await expect.poll(async () => {
    const records = await readFile(process.env.E2E_RECOVERY_OUTBOX, "utf8").catch((error) => {
      if (error.code !== "ENOENT") throw error;
      return "";
    });
    const sent = records.trim().split("\n").filter(Boolean).map(JSON.parse)
      .filter((item) => item.channel === channel && item.destination === destination);
    code = sent[count - 1]?.code;
    return Boolean(code);
  }, { message: "the isolated provider captured an OTP" }).toBe(true);
  return code;
}

export async function examinePage(page, path) {
  const failures = [];
  const pageError = (error) => failures.push(error.name);
  const responseListener = (response) => {
    const url = new URL(response.url());
    if (url.origin === new URL(page.url()).origin && response.status() >= 400) failures.push(url.pathname + " HTTP " + response.status());
  };
  const consoleListener = (message) => { if (message.type() === "error") failures.push("browser console error"); };
  const requestListener = (request) => {
    if (request.failure()?.errorText !== "net::ERR_ABORTED") failures.push(new URL(request.url()).pathname + " network failure");
  };
  page.on("pageerror", pageError);
  page.on("response", responseListener);
  page.on("console", consoleListener);
  page.on("requestfailed", requestListener);
  try {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    const assets = await page.locator("img").evaluateAll(async (images) => Promise.all(images.map(async (image) => {
      image.loading = "eager";
      await image.decode().catch(() => {});
      return image.naturalWidth > 0 || !image.getAttribute("src") ? "" : (image.currentSrc || image.src);
    })));
    expect(assets.filter(Boolean), "broken page images").toEqual([]);
    expect(failures, "browser or network errors").toEqual([]);
  } finally {
    page.off("pageerror", pageError);
    page.off("response", responseListener);
    page.off("console", consoleListener);
    page.off("requestfailed", requestListener);
  }
}
