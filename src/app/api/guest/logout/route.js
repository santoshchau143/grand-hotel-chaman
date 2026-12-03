import { NextResponse } from "next/server";
import { cookieOptions, guestCookie } from "@/lib/auth";
import { api, sameSite } from "@/lib/http";

export const POST = api((request) => {
  sameSite(request);
  const response = new NextResponse(null, { status: 303, headers: { Location: "/" } });
  response.cookies.set(guestCookie, "", { ...cookieOptions, maxAge: 0 });
  return response;
});
