import bcrypt from "bcryptjs";
import { connectDB } from "./mongodb.js";
import { field, phone, RequestError } from "./http.js";
import { passwordIssue } from "./password-policy.js";

const dummyHash = "$2b$12$KYVbZ5JFVfqu0oV98LnF5eTk4QTe2e4PQG7QNYfhumEpGdi/867AO";
const windowMs = 15 * 60_000;

export function emailField(value) {
  const email = field(value, "email address", 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new RequestError("Enter a valid email address.");
  return email;
}

function signInFilter(value) {
  const identifier = field(value, "email or mobile number", 254);
  return identifier.includes("@") ? { email: emailField(identifier) } : { phone: phone(identifier) };
}

export function loginPassword(value) {
  if (typeof value !== "string" || !value.length || Buffer.byteLength(value) > 72) {
    throw new RequestError("Enter a password of up to 72 bytes.");
  }
  return value;
}

export function newAccountPassword({ password, confirmPassword }) {
  const issue = passwordIssue(password);
  if (issue) throw new RequestError(issue);
  if (password !== confirmPassword) throw new RequestError("The passwords do not match.");
  return password;
}

export function signInAccount(model, input, reportFailure) {
  return authenticateAccount(model, signInFilter(input.identifier ?? input.email ?? input.phone), loginPassword(input.password), reportFailure);
}

export async function authenticateAccount(model, identity, password, reportFailure) {
  await connectDB();
  const now = new Date();
  const stale = new Date(+now - windowMs);
  const recent = { $gt: ["$attemptWindow", stale] };
  const account = await model.findOneAndUpdate({
    ...identity,
    $or: [{ failedAttempts: { $lt: 10 } }, { attemptWindow: { $lte: stale } }, { attemptWindow: { $exists: false } }],
  }, [{
    $set: {
      attemptWindow: { $cond: [recent, "$attemptWindow", now] },
      failedAttempts: { $cond: [recent, { $add: [{ $ifNull: ["$failedAttempts", 0] }, 1] }, 1] },
    },
  }], { updatePipeline: true }).select("+passwordHash");

  const hash = account?.passwordHash;
  let valid;
  try {
    valid = await bcrypt.compare(password, hash ?? dummyHash);
  } catch (error) {
    reportFailure?.("password_comparison_failed");
    throw error;
  }
  if (!account || !hash || !valid) {
    if (!account) reportFailure?.("account_lookup", identity);
    else reportFailure?.(/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(hash ?? "") ? "invalid_credentials" : "password_comparison_failed");
    throw new RequestError("Invalid sign-in or too many attempts. Try again later.", 401);
  }
  await model.updateOne({ _id: account._id }, { $set: { failedAttempts: 0 }, $unset: { attemptWindow: "" } });
  return account;
}

export async function setSignInPhone(model, id, input) {
  const number = phone(input.phone);
  const account = await authenticateAccount(model, { _id: id }, loginPassword(input.password));
  await model.init();
  try {
    const update = { $set: { phone: number } };
    if (account.phone !== number) {
      update.$unset = { recoveryPhone: "", recoveryPhoneClaim: "", phoneVerification: "" };
    }
    const result = await model.updateOne(
      { _id: id, passwordHash: account.passwordHash, phone: account.phone ?? null },
      update,
      { runValidators: true },
    );
    if (!result.matchedCount) throw new RequestError("Sign in again before changing your mobile number.", 401);
  } catch (error) {
    if (error.code === 11000) throw new RequestError("This mobile number is already linked to another account.", 409);
    throw error;
  }
  return { phone: number };
}
