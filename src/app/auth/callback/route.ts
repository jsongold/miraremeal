import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { finishLogin } from "@/lib/auth";

/** Where the link in the login email leads */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const done = code ? await finishLogin(code) : null;
  redirect(!done ? "/login?error=link" : done.planId ? `/checkout/${done.planId}` : "/me");
}
