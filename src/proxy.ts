import { type NextRequest, NextResponse } from "next/server";

/** Tells pages their own address, so that the login can lead back to it */
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("x-page", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: "/((?!api/|_next/|meals/|photos/).*)" };
