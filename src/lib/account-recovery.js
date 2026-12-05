import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import { after, NextResponse } from "next/server";
import Admin from "../models/Admin.js";
import Guest from "../models/Guest.js";
import OtpLimit from "../models/OtpLimit.js";
import { authenticateAccount, emailField, loginPassword, newAccountPassword } from "./credentials.js";
import { cookieOptions } from "./auth.js";
import { api, field, json, phone, RequestError } from "./http.js";
import { connectDB } from "./mongodb.js";
import { deliverCode, recoveryChannels } from "./otp-delivery.js";
import { normalizeGuestPhone } from "./guest-phone.js";

const reset = "passwordReset";
const flowVersion = 2;
const maxAttempts = 5;
const maxRequests = 5;
const resendAfter = 60;
const cooldown = resendAfter * 1000;
const sendWindow = 60 * 60_000;
const otpLifetime = 5 * 60_000;
const resetGrantSeconds = 5 * 60;
const guestSmsOutageKey = "guest-sms-provider-outage";

export const guestRecovery = { Model: Guest, scope: "guest", smsOnly: true };
export const staffRecovery = { Model: Admin, scope: "staff" };

function digest(parts) {
  const secret = process.env.OTP_SECRET || process.env.JWT_SECRET;
  if (!secret || secret.length < 32) throw new Error("Recovery signing key is missing or too short.");
  return createHmac("sha256", secret).update(JSON.stringify(parts)).digest("hex");
}

function codeDigest(scope, purpose, id, requestId, channel, destination, code) {
  return digest(["otp", scope, purpose, String(id), requestId, channel, destination, code]);
}

function grantDigest(scope, id, requestId, grant) {
  return digest(["reset-grant", scope, String(id), requestId, grant]);
}

function matchesDigest(actual, expected) {
  return typeof expected === "string" && /^[a-f\d]{64}$/.test(expected)
    && timingSafeEqual(Buffer.from(actual, "hex"), Buffer.from(expected, "hex"));
}

function versionFilter(version) {
  return version ? { sessionVersion: version } : { sessionVersion: { $in: [0, null] } };
}

function registeredContact(recovery, channel, destination) {
  return channel === "email" ? { email: destination } : { phone: recovery.smsOnly ? destination : destination.slice(3) };
}

function recoveryField(channel) {
  return channel === "email" ? "recoveryEmail" : "recoveryPhone";
}

function verifiedContact(recovery, channel, destination) {
  return { ...registeredContact(recovery, channel, destination), [recoveryField(channel)]: destination };
}

function verificationField(channel) {
  return channel === "email" ? "emailVerification" : "phoneVerification";
}

function isDeliveryChannel(channel) {
  return channel === "email" || channel === "sms";
}

function ensureDeliveryChannel(channel) {
  if (!isDeliveryChannel(channel)) throw new RequestError("Choose email or SMS to receive a code.");
  if (!recoveryChannels()[channel]) throw new RequestError("This delivery method is currently unavailable.", 503);
}

async function reportGuestSmsOutage() {
  await OtpLimit.updateOne({ _id: guestSmsOutageKey }, {
    $max: { expiresAt: new Date(Date.now() + cooldown) },
  }, { upsert: true });
}

async function takeOtpQuota(key, wait = 0) {
  const now = Date.now();
  const hour = Math.floor(now / sendWindow);
  const _id = digest(["otp-limit", ...key, hour]);
  const filter = {
    _id,
    count: { $lt: maxRequests },
    ...(wait && { lastRequestAt: { $lte: new Date(now - wait) } }),
  };
  try {
    await OtpLimit.updateOne(filter, {
      $inc: { count: 1 },
      $set: { lastRequestAt: new Date(now) },
      $setOnInsert: { expiresAt: new Date((hour + 1) * sendWindow) },
    }, { upsert: true });
    return true;
  } catch (error) {
    if (error.code === 11000) return false;
    throw error;
  }
}

async function reserveCode(recovery, account, purpose, requestId, channel, destination, identity, now = Date.now()) {
  const previous = account[purpose];
  if (purpose === reset && previous?.flowVersion === flowVersion && +previous.grantExpiresAt > now) return null;
  if (now - +previous?.sentAt < cooldown) return null;
  const sameWindow = now - +previous?.windowStart < sendWindow;
  const sendCount = sameWindow ? previous.sendCount + 1 : 1;
  if (sendCount > maxRequests) return null;

  let code;
  do {
    code = String(randomInt(1_000_000)).padStart(6, "0");
  } while (previous?.flowVersion === flowVersion && matchesDigest(
    codeDigest(recovery.scope, purpose, account._id, previous.requestId, previous.channel, previous.destination, code), previous.digest,
  ));

  const filter = {
    ...identity,
    _id: account._id,
    ...versionFilter(account.sessionVersion),
    [purpose + ".sentAt"]: previous?.sentAt ?? { $exists: false },
    ...(purpose === reset && { $or: [
      { "passwordReset.flowVersion": { $ne: flowVersion } },
      { "passwordReset.grantExpiresAt": { $exists: false } },
      { "passwordReset.grantExpiresAt": { $lte: new Date(now) } },
    ] }),
  };

  const result = await recovery.Model.updateOne(filter, {
    $set: {
      [purpose]: {
        flowVersion, requestId, channel, destination,
        digest: codeDigest(recovery.scope, purpose, account._id, requestId, channel, destination, code),
        attempts: 0, sentAt: new Date(now), expiresAt: new Date(Date.now() + otpLifetime),
        windowStart: sameWindow ? previous.windowStart : new Date(now), sendCount,
      },
    },
  });
  return result.modifiedCount ? code : null;
}

async function claimCode(recovery, input, purpose, owner = {}) {
  const { requestId, code } = input;
  const invalid = new RequestError("The code is invalid or expired. Request a new code if needed.");
  if (typeof requestId !== "string" || !/^[a-f\d]{48}$/.test(requestId) || typeof code !== "string" || !/^\d{6}$/.test(code)) throw invalid;

  await connectDB();
  const filter = {
    ...owner,
    [purpose + ".flowVersion"]: flowVersion,
    [purpose + ".requestId"]: requestId,
    [purpose + ".expiresAt"]: { $gt: new Date() },
    [purpose + ".digest"]: { $exists: true },
  };
  const account = await recovery.Model.findOneAndUpdate(
    { ...filter, [purpose + ".attempts"]: { $lt: maxAttempts } },
    { $inc: { [purpose + ".attempts"]: 1 } },
  ).select("+" + purpose).lean();
  if (!account) throw invalid;
  const challenge = account[purpose];
  const supplied = codeDigest(recovery.scope, purpose, account._id, requestId, challenge.channel, challenge.destination, code);
  if (!matchesDigest(supplied, challenge.digest)) throw invalid;
  return { challenge, filter: {
    ...filter, _id: account._id, ...versionFilter(account.sessionVersion), [purpose + ".expiresAt"]: { $gt: new Date() },
  } };
}

async function requestPasswordReset(recovery, input) {
  const identifier = recovery.smsOnly ? input.phone ?? input.identifier : field(input.identifier, "email or mobile number", 254);
  const channel = recovery.smsOnly ? "sms" : input.channel ?? (identifier.includes("@") ? "email" : "sms");
  if (recovery.smsOnly && input.channel != null && input.channel !== "sms") throw new RequestError("Choose SMS to receive a code.");
  ensureDeliveryChannel(channel);
  const destination = recovery.smsOnly ? normalizeGuestPhone(identifier)
    : channel === "email" ? emailField(identifier) : "+91" + phone(identifier);
  if (!destination) throw new RequestError("Enter a valid Indian mobile number.");
  const requestId = randomBytes(24).toString("hex");
  const requestedAt = Date.now();
  await connectDB();
  if (recovery.smsOnly && await OtpLimit.exists({ _id: guestSmsOutageKey, expiresAt: { $gt: new Date() } })) {
    throw new RequestError("SMS password recovery is currently unavailable. Try again later or contact the hotel.", 503);
  }

  // Keep account-specific reads, writes, and delivery outside the public response.
  if (await takeOtpQuota(["reset-request", recovery.scope, channel, destination], cooldown)) {
    after(async () => {
      try {
        const identity = verifiedContact(recovery, channel, destination);
        const account = await recovery.Model.findOne(identity).select("+passwordReset").lean();
        if (!account || !await takeOtpQuota(["delivery", channel, destination])) return;
        const code = await reserveCode(recovery, account, reset, requestId, channel, destination, identity, requestedAt);
        if (code) await deliverCode(channel, destination, code, "password reset", recovery.scope);
      } catch (error) {
        if (recovery.smsOnly && error.providerUnavailable) {
          await reportGuestSmsOutage().catch(() => console.error("Could not record guest SMS service availability."));
        }
        console.error("Password reset delivery failed:", recovery.scope, error.name);
      }
    });
  } else {
    console.warn("[otp] password reset request rate limited", { scope: recovery.scope, channel });
  }

  return { requestId, resendAfter, expiresIn: otpLifetime / 1000,
    message: recovery.smsOnly ? "If this mobile number is verified for a guest account, we’ll send a six-digit SMS code."
      : "If the contact is verified for this account, we’ll send a six-digit code." };
}

async function verifyPasswordResetCode(recovery, input) {
  const { filter, challenge } = await claimCode(recovery, input, reset, recovery.smsOnly ? { "passwordReset.channel": "sms" } : {});
  const grant = randomBytes(32).toString("hex");
  const result = await recovery.Model.updateOne(
    { ...filter, ...verifiedContact(recovery, challenge.channel, challenge.destination) },
    {
      $set: {
        "passwordReset.grantDigest": grantDigest(recovery.scope, filter._id, input.requestId, grant),
        "passwordReset.grantExpiresAt": new Date(Date.now() + resetGrantSeconds * 1000),
      },
      $unset: { "passwordReset.digest": "", "passwordReset.expiresAt": "", "passwordReset.attempts": "" },
    },
  );
  if (!result.modifiedCount) throw new RequestError("The code is invalid or expired.");
  return grant;
}

async function resetPassword(recovery, input, grant) {
  const { requestId } = input;
  const invalid = new RequestError("Your reset session is invalid or expired. Request a new code.", 401);
  if (typeof requestId !== "string" || !/^[a-f\d]{48}$/.test(requestId) || !/^[a-f\d]{64}$/.test(grant ?? "")) throw invalid;

  await connectDB();
  const filter = {
    "passwordReset.flowVersion": flowVersion,
    "passwordReset.requestId": requestId,
    "passwordReset.grantExpiresAt": { $gt: new Date() },
    ...(recovery.smsOnly && { "passwordReset.channel": "sms" }),
  };
  const account = await recovery.Model.findOne(filter).select("+passwordReset").lean();
  const challenge = account?.passwordReset;
  const expected = account && grantDigest(recovery.scope, account._id, requestId, grant);
  if (!challenge || !matchesDigest(expected, challenge.grantDigest)) throw invalid;
  const identity = verifiedContact(recovery, challenge.channel, challenge.destination);
  if (Object.entries(identity).some(([field, value]) => account[field] !== value)) throw invalid;

  const passwordHash = await bcrypt.hash(newAccountPassword(input), 12);
  const result = await recovery.Model.updateOne({
    ...filter, ...identity, _id: account._id, ...versionFilter(account.sessionVersion),
    "passwordReset.grantDigest": expected,
    "passwordReset.grantExpiresAt": { $gt: new Date() },
  }, {
    $set: { passwordHash, failedAttempts: 0 },
    $currentDate: { passwordChangedAt: true },
    $inc: { sessionVersion: 1 },
    $unset: { passwordReset: "", phoneVerification: "", emailVerification: "", attemptWindow: "", ...(recovery.smsOnly && { phoneChange: "" }) },
  });
  if (!result.modifiedCount) throw invalid;
}

export async function requestRecoveryContact(recovery, session, input, channel) {
  if (recovery.smsOnly && channel !== "sms") throw new RequestError("Choose SMS to receive a code.");
  ensureDeliveryChannel(channel);
  const account = await authenticateAccount(recovery.Model, { _id: session.id }, loginPassword(input.password));
  if ((account.sessionVersion ?? 0) !== session.version) throw new RequestError("Sign in again to continue.", 401);
  const destination = recovery.smsOnly ? normalizeGuestPhone(account.phone)
    : channel === "email" ? emailField(account.email) : "+91" + phone(account.phone);
  if (!destination) throw new RequestError("Add a valid mobile number first.");
  const verifiedField = recoveryField(channel);
  if (account[verifiedField] === destination) throw new RequestError("This contact is already verified.", 409);
  const purpose = verificationField(channel);
  const current = await recovery.Model.findOne({
    _id: session.id, ...versionFilter(session.version), ...registeredContact(recovery, channel, destination),
  }).select("+" + purpose).lean();
  if (!current) throw new RequestError("Sign in again to continue.", 401);

  const limited = new RequestError("Wait before requesting another code.", 429);
  if (!await takeOtpQuota(["enrollment", channel, destination], cooldown)) throw limited;
  const requestId = randomBytes(24).toString("hex");
  const code = await reserveCode(recovery, current, purpose, requestId, channel, destination, {
    ...registeredContact(recovery, channel, destination), [verifiedField]: { $ne: destination },
  });
  if (!code || !await takeOtpQuota(["delivery", channel, destination])) throw limited;
  try {
    await deliverCode(channel, destination, code, "contact verification", recovery.scope);
  } catch (error) {
    if (recovery.smsOnly && error.providerUnavailable) {
      await reportGuestSmsOutage().catch(() => console.error("Could not record guest SMS service availability."));
    }
    throw new RequestError("The code could not be sent. Try again later.", 503);
  }
  return { requestId, resendAfter };
}

export async function verifyRecoveryContact(recovery, session, input, channel) {
  if (recovery.smsOnly && channel !== "sms") throw new RequestError("Choose SMS to receive a code.");
  const purpose = verificationField(channel);
  const { challenge, filter } = await claimCode(recovery, input, purpose, {
    _id: session.id, ...versionFilter(session.version), [purpose + ".channel"]: channel,
  });
  const destination = challenge.destination;
  const verifiedField = recoveryField(channel);
  const result = await recovery.Model.updateOne({
    ...filter, ...registeredContact(recovery, channel, destination), [verifiedField]: { $ne: destination },
  }, {
    $set: { [verifiedField]: destination },
    $unset: { [purpose]: "", ...(channel === "sms" && { recoveryPhoneClaim: "" }) },
  });
  if (!result.modifiedCount) throw new RequestError("The code is invalid or expired.");
  return { success: true };
}

export async function requestGuestPhoneChange(session, input) {
  ensureDeliveryChannel("sms");
  const destination = normalizeGuestPhone(input.phone);
  if (!destination) throw new RequestError("Enter a valid Indian mobile number.");
  const account = await authenticateAccount(Guest, { _id: session.id }, loginPassword(input.password));
  if ((account.sessionVersion ?? 0) !== session.version) throw new RequestError("Sign in again to continue.", 401);
  if (destination === account.phone) throw new RequestError("This is already your sign-in number.");
  if (await Guest.exists({ phone: destination })) throw new RequestError("This mobile number is already linked to another account.", 409);

  const current = await Guest.findOne({ _id: session.id, ...versionFilter(session.version) }).select("+phoneChange").lean();
  if (!current) throw new RequestError("Sign in again to continue.", 401);
  const limited = new RequestError("Wait before requesting another code.", 429);
  const requestId = randomBytes(24).toString("hex");
  const code = await reserveCode(guestRecovery, current, "phoneChange", requestId, "sms", destination, {});
  if (!code || !await takeOtpQuota(["delivery", "sms", destination])) throw limited;
  try {
    await deliverCode("sms", destination, code, "contact verification", guestRecovery.scope);
  } catch (error) {
    if (error.providerUnavailable) {
      await reportGuestSmsOutage().catch(() => console.error("Could not record guest SMS service availability."));
    }
    throw new RequestError("SMS verification is currently unavailable. Try again later.", 503);
  }
  return { requestId, resendAfter };
}

export async function verifyGuestPhoneChange(session, input) {
  const { challenge, filter } = await claimCode(guestRecovery, input, "phoneChange", {
    _id: session.id, ...versionFilter(session.version), "phoneChange.channel": "sms",
  });
  const destination = normalizeGuestPhone(challenge.destination);
  if (!destination || destination !== challenge.destination) throw new RequestError("The code is invalid or expired.");
  try {
    const result = await Guest.updateOne(filter, {
      $set: { phone: destination, recoveryPhone: destination },
      $inc: { sessionVersion: 1 },
      $unset: { phoneChange: "", phoneVerification: "", recoveryPhoneClaim: "", passwordReset: "" },
    }, { runValidators: true });
    if (!result.modifiedCount) throw new RequestError("The code is invalid or expired.");
  } catch (error) {
    if (error.code === 11000) throw new RequestError("This mobile number is already linked to another account.", 409);
    throw error;
  }
  return { success: true };
}

export function passwordResetHandlers(recovery, cookie, path) {
  const options = { ...cookieOptions, path };
  function resetResponse(value, maxAge) {
    const response = NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
    response.cookies.set(cookie, value, { ...options, maxAge });
    return response;
  }
  return {
    POST: api(async (request) => requestPasswordReset(recovery, await json(request))),
    PATCH: api(async (request) => {
      const grant = await verifyPasswordResetCode(recovery, await json(request));
      return resetResponse(grant, resetGrantSeconds);
    }),
    PUT: api(async (request) => {
      await resetPassword(recovery, await json(request), request.cookies.get(cookie)?.value);
      return resetResponse("", 0);
    }),
  };
}
