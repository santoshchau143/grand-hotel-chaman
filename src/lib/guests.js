import bcrypt from "bcryptjs";
import { cache } from "react";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import Guest from "../models/Guest.js";
import { cookieOptions, guestCookie, guestSession, guestToken, sessionSeconds } from "./auth.js";
import { authenticateAccount, loginPassword, newAccountPassword } from "./credentials.js";
import { accountLink } from "./guest-paths.js";
import { enforcesGuestPhone, guestCollection, isSingleFieldIndex, isUniqueGuestPhoneIndex } from "./guest-constraints.js";
import { normalizeGuestPhone } from "./guest-phone.js";
import { field, RequestError } from "./http.js";
import { connectDB } from "./mongodb.js";

export const currentGuest = cache(async () => {
  const session = await guestSession();
  if (!session) return null;
  await connectDB();
  const account = await Guest.findById(session.id).select("name phone sessionVersion").lean();
  return account && (account.sessionVersion ?? 0) === session.version
    ? { id: session.id, name: account.name, phone: normalizeGuestPhone(account.phone), version: session.version }
    : null;
});

export async function requireGuest() {
  const guest = await currentGuest();
  if (!guest) throw new RequestError("Sign in to your guest account to continue.", 401);
  return guest;
}

export async function guestPage(next) {
  const guest = await currentGuest();
  if (!guest) redirect(accountLink("/login", next));
  return guest;
}

async function guestResponse(account) {
  const response = NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(guestCookie, await guestToken(account), { ...cookieOptions, maxAge: sessionSeconds });
  return response;
}

export async function registerGuest(input) {
  const name = field(input.name, "full name", 100);
  const mobile = normalizeGuestPhone(input.phone);
  if (!mobile) throw new RequestError("Enter a valid Indian mobile number.");
  const password = newAccountPassword(input);
  await requireGuestPhoneConstraints();
  const duplicate = new RequestError("An account already uses this mobile number. Sign in to continue.", 409);
  if (await Guest.exists({ phone: mobile })) throw duplicate;
  try {
    const guest = new Guest({ name, phone: mobile, passwordHash: await bcrypt.hash(password, 12) });
    const response = await guestResponse(guest);
    await guest.save();
    return response;
  } catch (error) {
    if (error.code === 11000) throw duplicate;
    throw error;
  }
}

export async function signInGuest(input) {
  const mobile = normalizeGuestPhone(input.phone ?? input.identifier);
  if (!mobile) throw new RequestError("Invalid sign-in or too many attempts. Try again later.", 401);
  const account = await authenticateAccount(Guest, { phone: mobile }, loginPassword(input.password));
  return guestResponse(account);
}

export async function requireGuestPhoneConstraints() {
  const { connection } = await connectDB();
  const unavailable = new RequestError("Guest account changes are temporarily unavailable. Contact the hotel for help.", 503);
  const collection = await connection.db.listCollections({ name: guestCollection }).next();
  const options = collection?.options;
  if (!enforcesGuestPhone(options?.validator) || options.validationLevel !== "strict" || options.validationAction !== "error") {
    throw unavailable;
  }
  const indexes = await Guest.collection.indexes();
  if (!indexes.some(isUniqueGuestPhoneIndex) || indexes.some((index) =>
    isSingleFieldIndex(index, "email") && index.unique && !index.sparse && !index.partialFilterExpression
  )) throw unavailable;
}
