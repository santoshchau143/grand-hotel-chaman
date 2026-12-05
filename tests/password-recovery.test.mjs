import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import nodemailer from "nodemailer";
import { deliverCode, recoveryChannels } from "../src/lib/otp-delivery.js";

const require = createRequire(import.meta.url);
const run = promisify(execFile);
const fixtures = {
  staff: { api: "/api/admin", email: "staff@example.test", phone: "9000000101" },
  guest: { api: "/api/guest", email: "guest@example.test", phone: "9000000102" },
  other: { api: "/api/guest", email: "second-guest@example.test", phone: "9000000103" },
};
const password = () => randomBytes(16).toString("hex");
const recoveryPath = (account) => account.api + "/password-reset";
const accountIdentity = (account) => account.api === "/api/admin" ? { email: account.email } : { phone: "+91" + account.phone };
const authCookie = (response) => response.headers.get("set-cookie").split(";")[0];
const emailEnv = {
  GMAIL_SMTP_USER: "hotel@example.test",
  GMAIL_SMTP_APP_PASSWORD: "abcd efgh ijkl mnop",
};
const smsEnv = {
  TWILIO_ACCOUNT_SID: "AC" + "1".repeat(32),
  TWILIO_AUTH_TOKEN: "2".repeat(32),
  TWILIO_MESSAGING_SERVICE_SID: "MG" + "3".repeat(32),
};

function restoreProviderEnv(t) {
  const keys = [...Object.keys(emailEnv), ...Object.keys(smsEnv)];
  const saved = keys.map((key) => [key, process.env[key]]);
  t.after(() => {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  for (const key of keys) delete process.env[key];
}

test("providers enable independently and log only invalid setting names", (t) => {
  restoreProviderEnv(t);
  const warnings = t.mock.method(console, "warn", () => {});
  assert.deepEqual(recoveryChannels(), { email: false, sms: false });
  Object.assign(process.env, emailEnv);
  assert.deepEqual(recoveryChannels(), { email: true, sms: false });
  delete process.env.GMAIL_SMTP_USER;
  Object.assign(process.env, smsEnv, { GMAIL_SMTP_APP_PASSWORD: "invalid-test-secret" });
  assert.deepEqual(recoveryChannels(), { email: false, sms: true });
  const logs = JSON.stringify(warnings.mock.calls.map((call) => call.arguments));
  assert.match(logs, /GMAIL_SMTP_APP_PASSWORD/);
  assert.doesNotMatch(logs, /invalid-test-secret/);
});

test("delivery errors contain provider codes and omit recipient and OTP", async (t) => {
  restoreProviderEnv(t);
  Object.assign(process.env, emailEnv, smsEnv);
  const recipient = "private@example.test";
  const code = "123456";
  const errors = t.mock.method(console, "error", () => {});
  t.mock.method(nodemailer, "createTransport", () => ({
    async sendMail() {
      throw Object.assign(new Error(recipient + " " + code), { code: "EAUTH", responseCode: 535 });
    }
  }));
  t.mock.method(globalThis, "fetch", async () => Response.json(
    { sid: "SM" + "1".repeat(32), status: "failed", error_code: 30007, body: code },
    { status: 201 },
  ));
  await assert.rejects(deliverCode("email", recipient, code, "contact verification", "guest"), /OTP delivery failed/);
  await assert.rejects(deliverCode("sms", "+919000000100", code, "password reset", "staff"), /OTP delivery failed/);
  const logs = JSON.stringify(errors.mock.calls.map((call) => call.arguments));
  assert.match(logs, /EAUTH/);
  assert.match(logs, /30007/);
  assert.doesNotMatch(logs, /private@example[.]test|123456|919000000100/);
});

async function freePort() {
  const server = createServer();
  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    return server.address().port;
  } finally { server.close(); }
}

test("password recovery through the built app", { timeout: 120_000 }, async (t) => {
  const uri = new URL(process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27028/?replicaSet=hoteldev&directConnection=true");
  assert.equal(uri.protocol, "mongodb:");
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(uri.hostname), "Use a local MongoDB replica set for tests.");
  const dbName = "hotel_recovery_test_" + randomBytes(6).toString("hex");
  uri.pathname = "/" + dbName;
  const database = new mongoose.mongo.MongoClient(uri.href, { serverSelectionTimeoutMS: 3500 });
  const folder = await mkdtemp(join(tmpdir(), "hotel-otp-"));
  const outbox = join(folder, "outbox.jsonl");
  const port = await freePort();
  const origin = "http://127.0.0.1:" + port;
  const env = {
    ...process.env,
    MONGODB_URI: uri.href,
    JWT_SECRET: password(),
    OTP_SECRET: password(),
    ...emailEnv,
    ...smsEnv,
    RECOVERY_TEST_OUTBOX: outbox,
    RECOVERY_TEST_OUTAGE_PHONE: "+919000000117",
    NEXT_TELEMETRY_DISABLED: "1",
  };
  let processExit;
  let app;
  let connected;
  const db = database.db(dbName);
  try {
    await database.connect();
    connected = true;
    const staff = fixtures.staff;
    // This existing staff password predates the new-password policy.
    staff.password = randomBytes(4).toString("hex");
    await db.collection("admins").insertOne({
      email: staff.email, phone: staff.phone, passwordHash: await bcrypt.hash(staff.password, 12),
      failedAttempts: 0, recoveryCodeDigests: ["obsolete-test-field"],
    });
    const legacy = fixtures.guest;
    legacy.password = password();
    const legacyHash = await bcrypt.hash(legacy.password, 12);
    const timestamps = { createdAt: new Date(0), updatedAt: new Date(0) };
    const guests = await db.createCollection("guests", { validator: {
      $jsonSchema: { required: ["name", "email"], properties: { name: { bsonType: "string" } } },
    } });
    await guests.createIndex({ email: 1 }, { unique: true });
    await guests.createIndex({ phone: 1 }, { unique: true, sparse: true });
    const legacyRecord = { name: "Legacy guest", email: legacy.email, phone: legacy.phone, passwordHash: legacyHash, ...timestamps };
    const { insertedId: legacyId } = await guests.insertOne(legacyRecord);
    const bookingId = new mongoose.Types.ObjectId();
    const references = [
      ["bookings", { _id: bookingId, guestAccount: legacyId }],
      ["payments", { _id: new mongoose.Types.ObjectId(), booking: bookingId }],
      ["enquiries", { _id: new mongoose.Types.ObjectId(), guestAccount: legacyId }],
    ];
    for (const [collection, reference] of references) {
      await db.collection(collection).insertOne(reference);
    }
    const migrationScript = fileURLToPath(new URL("../scripts/migrate-guest-phones.mjs", import.meta.url));
    const migrate = async (...args) => JSON.parse((await run(process.execPath, [migrationScript, "--database", dbName, ...args], {
      env: { ...env, GUEST_MIGRATION_URI: uri.href },
    })).stdout);

    await t.test("phone migration audits without writes, enforces database rules and preserves legacy data", async () => {
      const bad = await guests.insertOne({ name: "Unresolved fixture", email: "audit-blocker@example.test", phone: "91" + legacy.phone });
      await assert.rejects(migrate(), (error) => JSON.parse(error.stdout).duplicatePhoneGroups === 1 && error.code === 2);
      const apply = () => migrate("--apply", "--confirm-db", dbName);
      await assert.rejects(apply(), (error) => JSON.parse(error.stdout).blockers.length === 1 && error.code === 2);
      assert.equal((await guests.findOne({ _id: legacyId })).phone, legacy.phone);
      await guests.deleteOne({ _id: bad.insertedId });
      const dryRun = await migrate();
      assert.equal(dryRun.toNormalize, 1);
      assert.equal((await guests.findOne({ _id: legacyId })).phone, legacy.phone);
      assert.equal((await guests.indexes()).some((index) => index.name === "guest_phone_unique"), false);
      assert.deepEqual((await db.listCollections({ name: "guests" }).next()).options.validator,
        { $jsonSchema: { required: ["name", "email"], properties: { name: { bsonType: "string" } } } });
      assert.deepEqual((await apply()).verified, { uniquePhoneIndex: true, strictPhoneValidation: true, optionalEmailIndex: true });
      assert.equal((await apply()).toNormalize, 0);
      assert.deepEqual(await guests.findOne({ _id: legacyId }), { ...legacyRecord, _id: legacyId, phone: "+91" + legacy.phone });
      for (const [collection, reference] of references) {
        assert.deepEqual(await db.collection(collection).findOne({ _id: reference._id }), reference);
      }
      for (const phone of [undefined, null, "", " ", 9000000110, legacy.phone, "+919000000110\n", "+449000000110"]) {
        await assert.rejects(guests.insertOne({ name: "Direct write check", ...(phone !== undefined && { phone }) }), { code: 121 });
      }
      await assert.rejects(guests.insertOne({ name: "Duplicate check", phone: "+91" + legacy.phone }), { code: 11000 });
      await assert.rejects(guests.insertOne({ name: 1, phone: "+919000000110" }), { code: 121 });
      await assert.rejects(guests.updateOne({ _id: legacyId }, { $unset: { phone: "" } }), { code: 121 });
    });
    const mock = new URL("mock-recovery-delivery.mjs", import.meta.url).href;
    let output = "";
    app = spawn(process.execPath, ["--import", mock, require.resolve("next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(port)], {
      env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
    });
    processExit = new Promise((resolve, reject) => {
      app.once("error", reject);
      app.once("close", resolve);
    });
    for (const stream of [app.stdout, app.stderr]) stream.on("data", (line) => { output = (output + line).slice(-1800); });
    let ready = false;
    for (let attempt = 0; attempt < 120 && app.exitCode === null; attempt++) {
      ready = await fetch(origin + "/admin/login", { signal: AbortSignal.timeout(1500) }).then((r) => r.ok).catch(() => false);
      if (ready) break;
      await delay(150);
    }
    assert.ok(ready, "Built test server did not start. Run npm run build first.\n" + output);

    async function request(path, { method = "GET", data, cookie, status = 200 } = {}) {
      const response = await fetch(origin + path, {
        method, redirect: "manual", signal: AbortSignal.timeout(10_000),
        headers: { ...(data && { "Content-Type": "application/json" }), ...(cookie && { cookie }) },
        body: data && JSON.stringify(data),
      });
      assert.equal(response.status, status, path + " returned an unexpected status");
      return response;
    }

    const post = (data, cookie, status) => ({ method: "POST", data, cookie, status });
    const patch = (data, cookie, status) => ({ method: "PATCH", data, cookie, status });
    const put = (data, cookie, status) => ({ method: "PUT", data, cookie, status });
    const readSent = async () => (await readFile(outbox, "utf8").catch((error) => {
      if (error.code !== "ENOENT") throw error;
      return "";
    })).trim().split("\n").filter(Boolean).map(JSON.parse);
    async function waitForSent(channel, destination, count) {
      for (let i = 0; i < 100; i++) {
        const sent = (await readSent()).filter((item) => item.channel === channel && item.destination === destination);
        if (sent.length >= count) return sent[count - 1].code;
        await delay(40);
      }
      throw new Error("Expected mock OTP delivery did not arrive.");
    }

    async function login(account, status = 200) {
      const response = await request(account.api + "/login", post({ identifier: account === staff ? account.email : account.phone, password: account.password }, undefined, status));
      return status === 200 ? authCookie(response) : undefined;
    }
    async function register(account) {
      account.password = password();
      return authCookie(await request("/api/guest/register", post({
        name: "Recovery fixture", phone: account.phone, password: account.password, confirmPassword: account.password,
      })));
    }
    async function enroll(account, channel, cookie) {
      const path = account.api + (channel === "email" ? "/recovery-email" : "/recovery-phone");
      const destination = channel === "email" ? account.email : "+91" + account.phone;
      await request(path, post({ password: "incorrect-password" }, cookie, 401));
      const { requestId } = await (await request(path, post({ password: account.password }, cookie))).json();
      const code = await waitForSent(channel, destination, 1);
      await request(path, patch({ requestId, code }, cookie));
      const settingsPage = account === staff ? "/admin/account" : "/recovery-phone";
      const page = await (await request(settingsPage, { cookie })).text();
      assert.ok(page.replaceAll("<!-- -->", "").includes(destination + " is verified."));
      const accounts = db.collection(account === staff ? "admins" : "guests");
      const document = await accounts.findOne(accountIdentity(account));
      assert.equal(document[channel === "email" ? "recoveryEmail" : "recoveryPhone"], destination);
    }
    async function start(account, channel, identifier = channel === "email" ? account.email : account.phone) {
      const result = await (await request(recoveryPath(account), post({ channel, identifier }))).json();
      assert.deepEqual(Object.keys(result).sort(), ["expiresIn", "message", "requestId", "resendAfter"]);
      assert.equal(result.resendAfter, 60);
      assert.equal(result.expiresIn, 300);
      return result;
    }
    async function finish(account, requestId, code, oldSession) {
      const route = recoveryPath(account);
      await request(route, put({ requestId, password: password() }, undefined, 401));
      const response = await request(route, patch({ requestId, code }));
      assert.match(response.headers.get("set-cookie"), /HttpOnly/i);
      assert.match(response.headers.get("set-cookie"), /Secure/i);
      assert.match(response.headers.get("set-cookie"), /Max-Age=300/);
      const grant = authCookie(response);
      await request(route, patch({ requestId, code }, undefined, 400));
      await request(route, put({ requestId, password: "short", confirmPassword: "short" }, grant, 400));
      const currentPassword = account.password;
      const nextPassword = password();
      const input = { requestId, password: nextPassword, confirmPassword: nextPassword };
      const startedAt = Date.now();
      await request(route, put(input, grant));
      await request(route, put(input, grant, 401));
      const stored = await db.collection(account === staff ? "admins" : "guests").findOne(accountIdentity(account));
      assert.ok(stored.passwordChangedAt >= new Date(startedAt));
      if (account === staff) {
        await request("/api/admin/notifications", { cookie: oldSession, status: 401 });
      } else {
        await request("/profile", { cookie: oldSession, status: 307 });
      }
      await login({ ...account, password: currentPassword }, 401);
      account.password = nextPassword;
      return login(account);
    }
    async function clearCooldown(account) {
      const ago = new Date(Date.now() - 62_000);
      await db.collection("smslimits").updateMany({}, { $set: { lastRequestAt: ago } });
      await db.collection(account === staff ? "admins" : "guests").updateOne(
        { ...accountIdentity(account), "passwordReset.requestId": { $exists: true } }, { $set: { "passwordReset.sentAt": ago } },
      );
    }

    await t.test("staff login accepts either identifier and keeps failure diagnostics private", async () => {
      const path = "/api/admin/login";
      const missingEmail = "missing-staff@example.test";
      const badHashEmail = "missing-staff-hash@example.test";
      const incorrectPassword = password();
      const admins = db.collection("admins");
      const { passwordHash } = await admins.findOne({ email: staff.email });
      await admins.insertOne({ email: badHashEmail });

      async function rejected(identifier, password) {
        const response = await request(path, post({ identifier, password }, undefined, 401));
        assert.deepEqual(await response.json(), { error: "Invalid sign-in or too many attempts. Try again later." });
        assert.equal(response.headers.get("set-cookie"), null);
      }

      await rejected(missingEmail, incorrectPassword);
      await rejected(badHashEmail, incorrectPassword);
      await admins.updateOne({ email: staff.email }, { $set: { failedAttempts: 9, attemptWindow: new Date() } });
      await rejected(staff.email, incorrectPassword);
      await rejected("+91" + staff.phone, staff.password);
      assert.equal((await admins.findOne({ email: staff.email })).failedAttempts, 10);

      await admins.updateOne({ email: staff.email }, { $set: { attemptWindow: new Date(Date.now() - 16 * 60_000) } });
      for (const identifier of [" " + staff.email.toUpperCase() + " ", "+91 " + staff.phone]) {
        const response = await request(path, post({ identifier, password: staff.password }));
        const header = response.headers.get("set-cookie");
        assert.match(header, /^ghc_admin=/);
        assert.match(header, /HttpOnly/i);
        assert.match(header, /Secure/i);
        assert.match(header, /SameSite=Strict/i);
        await request("/api/admin/notifications", { cookie: authCookie(response) });
      }
      const account = await admins.findOne({ email: staff.email });
      assert.equal(account.failedAttempts, 0);
      assert.ok(account.passwordHash === passwordHash);

      const reasons = ["account_not_found", "password_comparison_failed", "invalid_credentials", "rate_limited"];
      for (let i = 0; i < 75 && reasons.some((reason) => !output.includes(reason)); i++) await delay(40);
      for (const reason of reasons) assert.ok(output.includes(reason), "Missing sanitized reason " + reason);
      assert.ok([staff.email, staff.phone, staff.password, missingEmail, badHashEmail, incorrectPassword, passwordHash]
        .every((sensitiveValue) => !output.includes(sensitiveValue)), "Staff sign-in logs contained sensitive data");
    });

    await t.test("login pages link to OTP recovery and backup endpoints are removed", async () => {
      const user = await (await request("/login")).text();
      const admin = await (await request("/admin/login")).text();
      assert.match(user, /\/forgot-password/);
      assert.match(admin, /\/admin\/forgot-password/);
      for (const path of ["/forgot-password", "/admin/forgot-password"]) {
        const page = await (await request(path)).text();
        assert.match(page, /Send OTP/);
        assert.doesNotMatch(page, /backup code/i);
      }
      for (const account of [staff, fixtures.guest]) {
        await request(account.api + "/recovery-codes", post({}, undefined, 404));
      }
    });

    await t.test("unverified and unknown destinations get the same response with no OTP", async () => {
      const other = fixtures.other;
      const session = await register(other);
      const sms = await start(other, "sms", other.phone);
      const absent = await start(other, "sms", "9000000115");
      assert.equal(sms.message, absent.message);
      await request(recoveryPath(other), post({ channel: "email", identifier: other.email }, undefined, 400));
      await request("/api/guest/recovery-email", post({ password: other.password }, session, 404));
      await request("/api/guest/login", post({ identifier: legacy.email, password: legacy.password }, undefined, 401));
      await request("/api/admin/recovery-email", post({ password: other.password }, session, 401));
      await request(recoveryPath(other), patch({ requestId: sms.requestId, code: "000000" }, undefined, 400));
      assert.deepEqual(await readSent(), []);
    });

    await t.test("migrated guest and staff can reset by SMS, and staff email reset still works", async () => {
      await request("/api/admin/login", post({ identifier: staff.phone, password: staff.password }));
      for (const account of [fixtures.guest, staff]) {
        let session = await login(account);
        for (const channel of account === staff ? ["email", "sms"] : ["sms"]) {
          await enroll(account, channel, session);
          const { requestId } = await start(account, channel);
          const code = await waitForSent(channel, channel === "email" ? account.email : "+91" + account.phone, 2);
          const document = await db.collection(account === staff ? "admins" : "guests").findOne(accountIdentity(account));
          assert.match(document.passwordReset.digest, /^[a-f0-9]{64}$/);
          assert.equal(document.passwordReset.code, undefined);
          assert.equal(document.passwordReset.expiresAt - document.passwordReset.sentAt >= 299_000, true);
          assert.ok(document.passwordReset.expiresAt - document.passwordReset.sentAt <= 305_000);
          await request(recoveryPath(account === staff ? fixtures.guest : staff), patch({ requestId, code }, undefined, 400));
          session = await finish(account, requestId, code, session);
        }
      }
    });

    await t.test("resend, expiry, verification attempts and delivery rate limits", async () => {
      const account = fixtures.other;
      const session = await login(account);
      await enroll(account, "sms", session);
      await clearCooldown(account);
      const destination = "+91" + account.phone;

      const original = await start(account, "sms");
      const firstCode = await waitForSent("sms", destination, 2);
      const early = await start(account, "sms");
      await request(recoveryPath(account), patch({ requestId: early.requestId, code: firstCode }, undefined, 400));
      assert.equal((await readSent()).filter((msg) => msg.destination === destination).length, 2);

      await clearCooldown(account);
      const resent = await start(account, "sms");
      const secondCode = await waitForSent("sms", destination, 3);
      assert.notEqual(firstCode, secondCode);
      await request(recoveryPath(account), patch({ requestId: original.requestId, code: firstCode }, undefined, 400));
      await guests.updateOne(accountIdentity(account), { $set: { "passwordReset.expiresAt": new Date(0) } });
      await request(recoveryPath(account), patch({ requestId: resent.requestId, code: secondCode }, undefined, 400));

      await clearCooldown(account);
      const limited = await start(account, "sms");
      const correct = await waitForSent("sms", destination, 4);
      const wrong = correct === "000000" ? "999999" : "000000";
      for (let attempt = 0; attempt < 5; attempt++) {
        await request(recoveryPath(account), patch({ requestId: limited.requestId, code: wrong }, undefined, 400));
      }
      await request(recoveryPath(account), patch({ requestId: limited.requestId, code: correct }, undefined, 400));

      await clearCooldown(account);
      await start(account, "sms");
      const latestCode = await waitForSent("sms", destination, 5);
      await clearCooldown(account);
      const throttled = await start(account, "sms");
      await request(recoveryPath(account), patch({ requestId: throttled.requestId, code: latestCode }, undefined, 400));
      assert.equal((await readSent()).filter((msg) => msg.destination === destination).length, 5);
    });

    await t.test("obsolete field migration is scoped, repeatable and preserves account access", async () => {
      const script = fileURLToPath(new URL("../scripts/remove-recovery-codes.mjs", import.meta.url));
      await db.collection("guests").updateOne({ email: fixtures.guest.email }, { $set: { recoveryCodeDigests: ["obsolete-test-field"] } });
      await run(process.execPath, [script], { env });
      assert.equal(await db.collection("guests").countDocuments({ recoveryCodeDigests: { $exists: true } }), 1);
      await run(process.execPath, [script, "--apply"], { env });
      await run(process.execPath, [script, "--apply"], { env });
      for (const collection of ["admins", "guests"]) {
        assert.equal(await db.collection(collection).countDocuments({ recoveryCodeDigests: { $exists: true } }), 0);
      }
      await login(fixtures.guest);
      await login(staff);
    });

    await t.test("changing a guest phone requires OTP, retains history and revokes the old session", async () => {
      const path = "/api/guest/sign-in-phone";
      const session = await login(legacy);
      const nextPhone = "9000000116";
      await request(path, post({ phone: fixtures.other.phone, password: legacy.password }, session, 409));
      const { requestId } = await (await request(path, post({ phone: "91 " + nextPhone, password: legacy.password }, session))).json();
      assert.equal((await guests.findOne({ _id: legacyId })).phone, "+91" + legacy.phone);
      await request(path, post({ phone: nextPhone, password: legacy.password }, session, 429));
      const code = await waitForSent("sms", "+91" + nextPhone, 1);
      await request(recoveryPath(legacy), patch({ requestId, code }, undefined, 400));
      await request(path, patch({ requestId, code: code === "000000" ? "999999" : "000000" }, session, 400));
      await request(path, patch({ requestId, code }, session));
      await request(path, patch({ requestId, code }, session, 401));
      await login(legacy, 401);
      await login({ ...legacy, phone: nextPhone });
      const changed = await guests.findOne({ _id: legacyId });
      assert.equal(changed.phone, "+91" + nextPhone);
      assert.equal(changed.recoveryPhone, changed.phone);
      for (const [collection, reference] of references) {
        assert.deepEqual(await db.collection(collection).findOne({ _id: reference._id }), reference);
      }
    });

    await t.test("provider outage has a generic availability response for any guest number", async () => {
      const phone = env.RECOVERY_TEST_OUTAGE_PHONE;
      await guests.insertOne({ name: "Outage fixture", phone, recoveryPhone: phone });
      const path = recoveryPath(legacy);
      await request(path, post({ phone }));
      for (let i = 0; i < 80 && !await db.collection("smslimits").findOne({ _id: "guest-sms-provider-outage" }); i++) await delay(50);
      const known = await (await request(path, post({ phone }, undefined, 503))).json();
      const unknown = await (await request(path, post({ phone: "9000000118" }, undefined, 503))).json();
      assert.deepEqual(known, unknown);
      assert.match(known.error, /SMS password recovery is currently unavailable/);
    });
  } finally {
    if (app) {
      app.kill();
      await processExit.catch(() => {});
    }
    try {
      if (connected && db.databaseName === dbName) await db.dropDatabase();
    } finally {
      await database.close();
      await rm(folder, { recursive: true, force: true });
    }
  }
});

