import "server-only";
import { createHash, randomBytes } from "node:crypto";

// Supabase login (PKCE). Only used to verify the address through the emailed link.
// auth.ts keeps the session, so the Supabase tokens are not stored.

export type SendError = "rateLimited" | "notAllowed" | "sendFailed";

function setting(name: "SUPABASE_URL" | "SUPABASE_PUBLISHABLE_KEY"): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

function post(path: string, body: object): Promise<Response> {
  return fetch(`${setting("SUPABASE_URL")}/auth/v1/${path}`, {
    method: "POST",
    headers: { apikey: setting("SUPABASE_PUBLISHABLE_KEY"), "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
}

/** Sends a login link. Pass the returned verifier to completeLink when the link is opened */
export async function sendLink(
  email: string,
  callbackUrl: string,
): Promise<{ verifier: string } | { error: SendError }> {
  const verifier = randomBytes(32).toString("base64url");
  const response = await post(`otp?${new URLSearchParams({ redirect_to: callbackUrl })}`, {
    email,
    create_user: true,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "s256",
  });
  if (response.ok) return { verifier };
  const { error_code: code } = (await response.json().catch(() => ({}))) as { error_code?: string };
  console.error("Could not send the login email", response.status, code);
  if (response.status === 429) return { error: "rateLimited" };
  if (code === "email_address_not_authorized") return { error: "notAllowed" };
  return { error: "sendFailed" };
}

/** Checks the code from the link and returns the verified email address, or null if the code is not valid */
export async function completeLink(code: string, verifier: string): Promise<string | null> {
  const response = await post("token?grant_type=pkce", { auth_code: code, code_verifier: verifier });
  if (!response.ok) {
    console.error("Could not verify the login link", response.status);
    return null;
  }
  const { user } = (await response.json()) as { user?: { email?: string } };
  return user?.email || null;
}
