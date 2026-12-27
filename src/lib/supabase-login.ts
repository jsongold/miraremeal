import "server-only";
import { createHash, randomBytes } from "node:crypto";

// Supabase のログイン（PKCE）。メールのリンクで本人のアドレスだと確かめるところまでを任せる。
// ログインしたあとの状態は auth.ts が持つので、Supabase のトークンは保存しない。

export type SendError = "rateLimited" | "notAllowed" | "sendFailed";

function setting(name: "SUPABASE_URL" | "SUPABASE_PUBLISHABLE_KEY"): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} が設定されていません`);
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

/** ログイン用のリンクを送る。返した verifier は、リンクを開いたときに completeLink へ渡す */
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
  console.error("ログインのメールを送れませんでした", response.status, code);
  if (response.status === 429) return { error: "rateLimited" };
  if (code === "email_address_not_authorized") return { error: "notAllowed" };
  return { error: "sendFailed" };
}

/** リンクから戻ってきた code を確かめ、本人のメールアドレスを返す。使えない code なら null */
export async function completeLink(code: string, verifier: string): Promise<string | null> {
  const response = await post("token?grant_type=pkce", { auth_code: code, code_verifier: verifier });
  if (!response.ok) {
    console.error("ログインのリンクを確かめられませんでした", response.status);
    return null;
  }
  const { user } = (await response.json()) as { user?: { email?: string } };
  return user?.email || null;
}
