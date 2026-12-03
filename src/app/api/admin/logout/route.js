import { NextResponse } from "next/server";
import { adminCookie, cookieOptions } from "@/lib/auth";
import { api, sameSite } from "@/lib/http";

export const POST = api((request) => {
  sameSite(request);
  const response = new NextResponse(null, { status: 303, headers: { Location: "/" } });
  response.cookies.set(adminCookie, "", { ...cookieOptions, maxAge: 0 });
  return response;
});
