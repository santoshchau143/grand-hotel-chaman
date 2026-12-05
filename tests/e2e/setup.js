import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { localDatabaseUrl, recoveryStaffEmail, staffEmail } from "./support.js";
import { migrateGuestPhones } from "../../scripts/migrate-guest-phones.mjs";

const require = createRequire(import.meta.url);
const origin = "http://127.0.0.1:3199";

export default async function setup() {
  const existing = await fetch(origin, { signal: AbortSignal.timeout(1500) }).then(() => true, () => false);
  if (existing) throw new Error("Port 3199 is already in use. The test suite requires its own server.");
  const uri = localDatabaseUrl();
  const dbName = "hotel_browser_test_" + randomBytes(8).toString("hex");
  uri.pathname = "/" + dbName;
  const mongo = new mongoose.mongo.MongoClient(uri.href, { serverSelectionTimeoutMS: 3500 });
  const temporary = await mkdtemp(join(tmpdir(), "hotel-e2e-"));
  const secret = () => randomBytes(32).toString("hex");
  const testEnv = {
    MONGODB_URI: uri.href, JWT_SECRET: secret(), OTP_SECRET: secret(),
    RECOVERY_TEST_OUTBOX: join(temporary, "otp.jsonl"),
    GMAIL_SMTP_USER: "hotel@example.test", GMAIL_SMTP_APP_PASSWORD: "abcd efgh ijkl mnop",
    TWILIO_ACCOUNT_SID: "AC" + "1".repeat(32), TWILIO_AUTH_TOKEN: "2".repeat(32),
    TWILIO_MESSAGING_SERVICE_SID: "MG" + "3".repeat(32),
    RAZORPAY_KEY_ID: "rzp_test_localfixture", RAZORPAY_KEY_SECRET: secret(), RAZORPAY_WEBHOOK_SECRET: secret(),
    E2E_STAFF_PASSWORD: secret(), NEXT_TELEMETRY_DISABLED: "1",
  };
  let app, stopped, connected;
  const db = mongo.db(dbName);
  async function cleanup() {
    if (app) {
      app.kill();
      await stopped;
    }
    try {
      if (connected && db.databaseName === dbName) await db.dropDatabase();
    } finally {
      await mongo.close();
      await rm(temporary, { recursive: true, force: true });
    }
  }
  try {
    await mongo.connect();
    connected = true;
    await db.createCollection("guests");
    const migration = await migrateGuestPhones(db, { apply: true });
    if (!migration.verified) throw new Error("Guest constraints could not be applied in the test database.");
    const passwordHash = await bcrypt.hash(testEnv.E2E_STAFF_PASSWORD, 12);
    await db.collection("admins").insertMany([
      { email: staffEmail, phone: "9000000101", passwordHash, sessionVersion: 0 },
      { email: recoveryStaffEmail, phone: "9000000104", passwordHash, sessionVersion: 0 },
    ]);
    await db.collection("rooms").insertMany([
      { number: "E2E-AC", type: "AC Room", capacity: 2, price: 150000, image: "/images/room-ac.jpg", active: true, demo: false, amenities: ["Test room amenity"] },
      { number: "E2E-STANDARD", type: "Non-AC Room", capacity: 2, price: 90000, image: "/images/room-standard.jpg", active: true, demo: false },
    ]);
    app = spawn(process.execPath, [
      "--import", new URL("../mock-recovery-delivery.mjs", import.meta.url).href,
      "--import", new URL("./mock-razorpay.js", import.meta.url).href,
      require.resolve("next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", "3199",
    ], { env: { ...process.env, ...testEnv }, windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
    stopped = once(app, "close").catch(() => {});
    let diagnostics = "";
    app.stderr.on("data", (data) => { diagnostics = (diagnostics + data).slice(-2000); });
    for (let attempt = 0; attempt < 100 && app.exitCode === null; attempt++) {
      const ready = await fetch(origin + "/api/rooms", { signal: AbortSignal.timeout(1500) })
        .then((response) => response.ok, () => false);
      if (ready) {
        Object.assign(process.env, {
          E2E_MONGO_URI: uri.href, E2E_RECOVERY_OUTBOX: testEnv.RECOVERY_TEST_OUTBOX,
          E2E_STAFF_PASSWORD: testEnv.E2E_STAFF_PASSWORD, E2E_WEBHOOK_SECRET: testEnv.RAZORPAY_WEBHOOK_SECRET,
          E2E_RAZORPAY_SECRET: testEnv.RAZORPAY_KEY_SECRET,
        });
        return cleanup;
      }
      await delay(150);
    }
    throw new Error("The isolated Next.js server did not start. Run npm run build first.\n" + diagnostics);
  } catch (failure) {
    await cleanup();
    throw failure;
  }
}
