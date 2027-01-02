import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { finishLogin } from "@/lib/auth";
import { afterLogin } from "@/lib/next-path";

/** Where the link in the login email leads */
export async function GET(request: NextRequest) {
  const { done, plan, next } = await finishLogin(request.nextUrl.searchParams.get("code"));
  if (done) redirect(afterLogin({ plan, next }));
  redirect(`/login?${new URLSearchParams({ error: "link", ...(plan && { plan }), ...(next && { next }) })}`);
}
