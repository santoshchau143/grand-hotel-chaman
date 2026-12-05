import { after, NextResponse } from "next/server";
import Admin from "@/models/Admin";
import { adminCookie, adminToken, cookieOptions, sessionSeconds } from "@/lib/auth";
import { api, json } from "@/lib/http";
import { signInAccount } from "@/lib/credentials";

function reportFailure(reason, identity) {
  if (reason !== "account_lookup") {
    console.warn("[staff-login]", { reason });
    return;
  }

  after(async () => {
    try {
      const found = await Admin.exists(identity);
      console.warn("[staff-login]", { reason: found ? "rate_limited" : "account_not_found" });
    } catch {
      console.error("[staff-login]", { reason: "account_diagnostic_failed" });
    }
  });
}

export const POST = api(async (request) => {
  const admin = await signInAccount(Admin, await json(request), reportFailure);
  const response = NextResponse.json({ success: true });
  response.cookies.set(adminCookie, await adminToken(admin), { ...cookieOptions, maxAge: sessionSeconds });
  return response;
});
