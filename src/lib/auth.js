import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { cache } from "react";
import Admin from "../models/Admin.js";
import { RequestError } from "./http.js";
import { connectDB } from "./mongodb.js";

export const adminCookie = "ghc_admin";
export const guestCookie = "ghc_guest";
export const sessionSeconds = 60 * 60 * 8;
const adminIssuer = "grand-hotel-chaman";
const guestIssuer = "grand-hotel-chaman-guest";
export const cookieOptions = {
  httpOnly: true,
  sameSite: "strict",
  secure: process.env.NODE_ENV === "production",
  path: "/",
};

function secret() {
  const key = process.env.JWT_SECRET ?? "";
  if (key.length < 32) {
    console.error("Session configuration error: JWT_SECRET must contain at least 32 characters.");
    throw new Error("JWT_SECRET must contain at least 32 characters.");
  }
  return new TextEncoder().encode(key);
}

function signSession(id, issuer, claims = {}) {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(id))
    .setIssuer(issuer)
    .setIssuedAt()
    .setExpirationTime("8h")
    .sign(secret());
}

async function readSession(cookie, issuer) {
  const token = (await cookies()).get(cookie)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), {
      algorithms: ["HS256"], issuer,
    });
    return /^[a-f\d]{24}$/.test(payload.sub ?? "") ? payload : null;
  } catch {
    return null;
  }
}

export function adminToken(admin) {
  return signSession(admin._id, adminIssuer, { version: admin.sessionVersion ?? 0 });
}

export async function adminSessionIsCurrent({ id, version }) {
  await connectDB();
  const account = await Admin.findById(id).select("sessionVersion").lean();
  return Boolean(account && (account.sessionVersion ?? 0) === version);
}

export const currentAdmin = cache(async () => {
  const token = await readSession(adminCookie, adminIssuer);
  if (!token) return null;
  const session = { id: token.sub, version: token.version ?? 0 };
  return await adminSessionIsCurrent(session) ? session : null;
});

export async function adminSession() {
  return (await currentAdmin())?.id ?? null;
}

export function guestToken(guest) {
  return signSession(guest._id, guestIssuer, { version: guest.sessionVersion ?? 0 });
}

export async function guestSession() {
  const session = await readSession(guestCookie, guestIssuer);
  return session ? { id: session.sub, version: session.version ?? 0 } : null;
}

export async function requireAdmin() {
  return (await requireAdminAccount()).id;
}

export async function requireAdminAccount() {
  const session = await currentAdmin();
  if (!session) throw new RequestError("Please sign in as an administrator.", 401);
  return session;
}
