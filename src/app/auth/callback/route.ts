import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { finishLogin } from "@/lib/auth";

/** ログインのメールのリンクから戻ってくる場所 */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const done = code ? await finishLogin(code) : false;
  redirect(done ? "/me" : "/login?error=link");
}
