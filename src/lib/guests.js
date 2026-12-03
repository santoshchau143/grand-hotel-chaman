import bcrypt from "bcryptjs";
import { cache } from "react";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import Guest from "../models/Guest.js";
import { cookieOptions, guestCookie, guestSession, guestToken, sessionSeconds } from "./auth.js";
import { emailField, newAccountPassword, signInAccount } from "./credentials.js";
import { accountLink } from "./guest-paths.js";
import { field, phone, RequestError } from "./http.js";
import { connectDB } from "./mongodb.js";

export const currentGuest = cache(async () => {
  const session = await guestSession();
  if (!session) return null;
  await connectDB();
  const account = await Guest.findById(session.id).select("name sessionVersion").lean();
  return account && (account.sessionVersion ?? 0) === session.version
    ? { id: session.id, name: account.name, version: session.version }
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
  const email = emailField(input.email);
  const mobile = phone(input.phone);
  const password = newAccountPassword(input);
  await connectDB();
  await Guest.init();
  try {
    const guest = new Guest({ name, email, phone: mobile, passwordHash: await bcrypt.hash(password, 12) });
    const response = await guestResponse(guest);
    await guest.save();
    return response;
  } catch (error) {
    if (error.code === 11000) throw new RequestError("An account already uses this email or mobile number. Sign in to continue.", 409);
    throw error;
  }
}

export async function signInGuest(input) {
  const account = await signInAccount(Guest, input);
  return guestResponse(account);
}
