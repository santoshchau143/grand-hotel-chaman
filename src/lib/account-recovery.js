import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import { after, NextResponse } from "next/server";
import Admin from "../models/Admin.js";
import Guest from "../models/Guest.js";
import SmsLimit from "../models/SmsLimit.js";
import { authenticateAccount, emailField, loginPassword } from "./credentials.js";
import { newGuestPassword } from "./guests.js";
import { cookieOptions } from "./auth.js";
import { api, field, json, phone, RequestError } from "./http.js";
import { connectDB } from "./mongodb.js";
import { deliverCode, recoveryChannels } from "./otp-delivery.js";

const reset = "passwordReset";
const enrollment = "phoneVerification";
const maxAttempts = 5;
const cooldown = 90_000;
const sendWindow = 60 * 60_000;
const lifetime = 10 * 60_000;
const passwordResetGrantSeconds = 10 * 60;

export const guestRecovery = { Model: Guest, scope: "guest", password: newGuestPassword };
export const staffRecovery = { Model: Admin, scope: "staff", password: newStaffPassword };

function newStaffPassword({ password, confirmPassword }) {
  if (typeof password !== "string" || password.length < 12 || Buffer.byteLength(password) > 72 || password !== password.trim()) {
    throw new RequestError("Use at least 12 characters and at most 72 bytes, with no spaces at either end.");
  }
  if (password !== confirmPassword) throw new RequestError("The passwords do not match.");
  return password;
}

function recoveryDigest(value) {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) throw new Error("JWT_SECRET is missing or too short.");
  return createHmac("sha256", secret).update(value).digest("hex");
}

function codeDigest(scope, requestId, code) {
  return recoveryDigest(scope + "-otp:" + requestId + ":" + code);
}

async function sendCode(channel, recipient, code, purpose) {
  if (channel === "sms") {
    const hour = Math.floor(Date.now() / sendWindow);
    const id = recoveryDigest("guest-sms-limit:" + hour + ":" + recipient);
    try {
      await SmsLimit.updateOne({ _id: id, count: { $lt: 5 } }, {
        $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((hour + 1) * sendWindow) },
      }, { upsert: true });
    } catch (error) {
      if (error.code === 11000) throw new RequestError("Wait before requesting another code for this mobile number.", 429);
      throw error;
    }
  }
  await deliverCode(channel, recipient, code, purpose);
}

function versionFilter(version) {
  return version ? { sessionVersion: version } : { sessionVersion: { $in: [0, null] } };
}

function backupCodeDigest(scope, email, code) {
  return recoveryDigest(scope + "-backup-code:" + email + ":" + code);
}

export async function createRecoveryCodes({ Model, scope }, session, input) {
  const account = await authenticateAccount(Model, { _id: session.id }, loginPassword(input.password));
  if ((account.sessionVersion ?? 0) !== session.version) throw new RequestError("Sign in again to continue.", 401);
  const codes = Array.from({ length: 8 }, () => randomBytes(16).toString("hex").toUpperCase());
  const recoveryCodeDigests = codes.map((code) => backupCodeDigest(scope, account.email, code));
  const result = await Model.updateOne(
    { _id: session.id, ...versionFilter(session.version) },
    { $set: { recoveryCodeDigests } },
  );
  if (!result.matchedCount) throw new RequestError("Sign in again to continue.", 401);
  return { codes: codes.map((code) => code.match(/.{8}/g).join("-")) };
}

async function reserveCode({ Model, scope }, account, purpose, requestId, destinationPhone) {
  const previous = account[purpose];
  const now = Date.now();
  if (purpose === reset && +previous?.grantExpiresAt > now) return null;
  if (now - +previous?.sentAt < cooldown) return null;
  const sameWindow = now - +previous?.windowStart < sendWindow;
  const sendCount = sameWindow ? previous.sendCount + 1 : 1;
  if (sendCount > 5) return null;
  const code = String(randomInt(1_000_000)).padStart(6, "0");
  const filter = {
    _id: account._id,
    ...versionFilter(account.sessionVersion),
    [purpose + ".sentAt"]: previous?.sentAt ?? { $exists: false },
    ...(purpose === reset && { $or: [
      { "passwordReset.grantExpiresAt": { $exists: false } },
      { "passwordReset.grantExpiresAt": { $lte: new Date(now) } },
    ] }),
    ...(purpose === enrollment && { recoveryPhone: { $exists: false } }),
  };
  const result = await Model.updateOne(filter, {
    $set: {
      [purpose]: {
        requestId, digest: codeDigest(scope, requestId, code), attempts: 0,
        sentAt: new Date(now), expiresAt: new Date(now + lifetime),
        windowStart: sameWindow ? previous.windowStart : new Date(now), sendCount,
        ...(destinationPhone && { phone: destinationPhone }),
      },
    },
  });
  return result.modifiedCount ? code : null;
}

async function claimCode({ Model, scope }, input, purpose, owner = {}) {
  const { requestId, code } = input;
  const invalid = new RequestError("The code is invalid or expired. Request a new code if needed.");
  if (typeof requestId !== "string" || !/^[a-f\d]{48}$/.test(requestId) || typeof code !== "string" || !/^\d{6}$/.test(code)) {
    throw invalid;
  }
  await connectDB();
  const filter = {
    ...owner,
    [purpose + ".requestId"]: requestId,
    [purpose + ".expiresAt"]: { $gt: new Date() },
  };
  const account = await Model.findOneAndUpdate(
    { ...filter, [purpose + ".attempts"]: { $lt: maxAttempts } },
    { $inc: { [purpose + ".attempts"]: 1 } },
  ).select("+" + purpose).lean();
  if (!account) throw invalid;
  const supplied = Buffer.from(codeDigest(scope, requestId, code), "hex");
  const saved = Buffer.from(account[purpose].digest, "hex");
  if (!timingSafeEqual(supplied, saved)) throw invalid;
  return { account, filter: { ...filter, _id: account._id, [purpose + ".expiresAt"]: { $gt: new Date() } } };
}

async function requestPasswordReset(recovery, input) {
  const identifier = field(input.identifier, "email or mobile number", 254);
  const channel = input.channel ?? (identifier.includes("@") ? "email" : "sms");
  if (channel !== "email" && channel !== "sms") throw new RequestError("Choose SMS or email to receive a code.");
  const contact = channel === "email" ? emailField(identifier) : "+91" + phone(identifier);
  if (!recoveryChannels()[channel]) throw new RequestError("This delivery method is currently unavailable.", 503);
  const requestId = randomBytes(24).toString("hex");
  await connectDB();
  const identity = channel === "email" ? { email: contact } : { recoveryPhone: contact };
  const accounts = await recovery.Model.find(identity).select("+passwordReset").limit(2).lean();
  if (accounts.length === 1) {
    const code = await reserveCode(recovery, accounts[0], reset, requestId);
    if (code) {
      after(async () => {
        try {
          const purpose = recovery.scope === "staff" ? "staff password reset" : "password reset";
          await sendCode(channel, contact, code, purpose);
        } catch (error) {
          console.error("Password reset delivery failed:", recovery.scope, error?.name);
        }
      });
    }
  }
  return { requestId };
}

function grantDigest(scope, requestId, grant) {
  return recoveryDigest(scope + "-reset-grant:" + requestId + ":" + grant);
}

async function verifyPasswordResetCode(recovery, input) {
  const { filter } = await claimCode(recovery, input, reset);
  const grant = randomBytes(32).toString("hex");
  const result = await recovery.Model.updateOne(filter, {
    $set: {
      "passwordReset.grantDigest": grantDigest(recovery.scope, input.requestId, grant),
      "passwordReset.grantExpiresAt": new Date(Date.now() + passwordResetGrantSeconds * 1000),
    },
    $unset: { "passwordReset.digest": "", "passwordReset.expiresAt": "", "passwordReset.attempts": "" },
  });
  if (!result.modifiedCount) throw new RequestError("The code is invalid or expired.");
  return grant;
}

async function resetPassword(recovery, input, grant) {
  const { requestId } = input;
  const invalid = new RequestError("Your reset session is invalid or expired. Request a new code.", 401);
  if (typeof requestId !== "string" || !/^[a-f\d]{48}$/.test(requestId) || !/^[a-f\d]{64}$/.test(grant ?? "")) {
    throw invalid;
  }
  const password = recovery.password(input);
  await connectDB();
  const filter = {
    "passwordReset.requestId": requestId,
    "passwordReset.grantDigest": grantDigest(recovery.scope, requestId, grant),
    "passwordReset.grantExpiresAt": { $gt: new Date() },
  };
  if (!await recovery.Model.exists(filter)) throw invalid;
  const passwordHash = await bcrypt.hash(password, 12);
  const result = await recovery.Model.updateOne(
    { ...filter, "passwordReset.grantExpiresAt": { $gt: new Date() } },
    passwordResetUpdate(passwordHash),
  );
  if (!result.modifiedCount) throw invalid;
}

function passwordResetUpdate(passwordHash) {
  return {
    $set: { passwordHash, failedAttempts: 0 },
    $inc: { sessionVersion: 1 },
    $unset: { passwordReset: "", phoneVerification: "", attemptWindow: "" },
  };
}

async function resetWithRecoveryCode(recovery, input) {
  const email = emailField(input.identifier);
  const code = field(input.backupCode, "backup code", 64).replace(/[\s-]/g, "").toUpperCase();
  const invalid = new RequestError("The email address or backup code is invalid.");
  if (!/^[A-F0-9]{32}$/.test(code)) throw invalid;
  const password = recovery.password(input);
  const digest = backupCodeDigest(recovery.scope, email, code);
  await connectDB();
  const filter = { email, recoveryCodeDigests: digest };
  const account = await recovery.Model.findOne(filter).select("sessionVersion").lean();
  if (!account) throw invalid;

  const passwordHash = await bcrypt.hash(password, 12);
  const result = await recovery.Model.updateOne(
    { ...filter, _id: account._id, ...versionFilter(account.sessionVersion) },
    { ...passwordResetUpdate(passwordHash), $pull: { recoveryCodeDigests: digest } },
  );
  if (!result.modifiedCount) throw invalid;
}

export async function requestRecoveryPhone(recovery, session, input) {
  if (!recoveryChannels().sms) throw new RequestError("SMS verification is currently unavailable.", 503);
  const number = "+91" + phone(input.phone);
  const password = loginPassword(input.password);
  const account = await recovery.Model.findById(session.id).select("+phoneVerification").lean();
  if (!account || account.recoveryPhone) throw new RequestError("A recovery phone is already linked.", 409);
  const authenticated = await authenticateAccount(recovery.Model, { _id: session.id }, password);
  if ((authenticated.sessionVersion ?? 0) !== session.version) throw new RequestError("Sign in again to continue.", 401);
  const requestId = randomBytes(24).toString("hex");
  const code = await reserveCode(recovery, account, enrollment, requestId, number);
  if (!code) throw new RequestError("Wait before requesting another code.", 429);
  await sendCode("sms", number, code, "phone verification");
  return { requestId };
}

export async function verifyRecoveryPhone(recovery, session, input) {
  const { account, filter } = await claimCode(recovery, input, enrollment, {
    _id: session.id, ...versionFilter(session.version), recoveryPhone: { $exists: false },
  });
  const number = account.phoneVerification.phone;
  const duplicate = new RequestError("This mobile number is already linked for recovery.", 409);
  await recovery.Model.init();
  if (await recovery.Model.exists({ recoveryPhone: number, _id: { $ne: account._id } })) throw duplicate;
  try {
    const result = await recovery.Model.updateOne(filter, {
      $set: { recoveryPhone: number, recoveryPhoneClaim: number },
      $unset: { phoneVerification: "" },
    });
    if (!result.modifiedCount) throw new RequestError("The code is invalid or expired.");
  } catch (error) {
    if (error.code === 11000) throw duplicate;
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
      return resetResponse(grant, passwordResetGrantSeconds);
    }),
    PUT: api(async (request) => {
      const input = await json(request);
      if (input.channel === "backup") await resetWithRecoveryCode(recovery, input);
      else await resetPassword(recovery, input, request.cookies.get(cookie)?.value);
      return resetResponse("", 0);
    }),
  };
}

