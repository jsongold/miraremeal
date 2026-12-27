import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { cache } from "react";
import { db } from "./db";
import { completeLink, type SendError, sendLink } from "./supabase-login";
import type { User } from "./types";

// ログイン。メールアドレスの確認は Supabase に任せ、ログインの状態は署名した Cookie で持つ。
// AUTH_MODE=dev のときは、確認なしで入れる仮のログインになる。

const SESSION_COOKIE = "session";
const SESSION_SECONDS = 60 * 60 * 24 * 30;
const VERIFIER_COOKIE = "login-verifier";
const VERIFIER_SECONDS = 60 * 60;

export function isDevLogin(): boolean {
  if (process.env.AUTH_MODE !== "dev") return false;
  if (process.env.VERCEL) throw new Error("仮のログインは、手元の開発環境でだけ使えます");
  return true;
}

function sign(userId: string): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET が設定されていません");
  return createHmac("sha256", secret).update(userId).digest("hex");
}

function verify(value: string): string | null {
  const [userId, signature] = value.split(".");
  if (!userId || !signature) return null;
  const expected = Buffer.from(sign(userId));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual) ? userId : null;
}

export const getUser = cache(async (): Promise<User | null> => {
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  const userId = value ? verify(value) : null;
  if (!userId) return null;
  const [user] = await db()<User[]>`select id, email from profiles where id = ${userId}`;
  return user ?? null;
});

function cookieOptions(maxAge: number) {
  // リンクはメールから開くので、strict では Cookie が届かない
  return { httpOnly: true, sameSite: "lax", secure: Boolean(process.env.VERCEL), path: "/", maxAge } as const;
}

/** 本人と確かめたメールアドレスの会員を探し、いなければ登録して、ログインする */
async function startSession(email: string): Promise<void> {
  const [user] = await db()<{ id: string }[]>`
    insert into profiles (email) values (${email.trim().toLowerCase()})
    on conflict (email) do update set email = excluded.email
    returning id`;
  if (!user) throw new Error("会員を登録できませんでした");
  (await cookies()).set(SESSION_COOKIE, `${user.id}.${sign(user.id)}`, cookieOptions(SESSION_SECONDS));
}

function siteUrl(): string {
  if (process.env.SITE_URL) return process.env.SITE_URL;
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (!host) throw new Error("SITE_URL が設定されていません");
  return `https://${host}`;
}

/** ログイン用のリンクをメールで送る。仮のログインでは、送らずにそのままログインする */
export async function requestLogin(email: string): Promise<"signedIn" | "sent" | SendError> {
  if (isDevLogin()) {
    await startSession(email);
    return "signedIn";
  }
  const result = await sendLink(email, `${siteUrl()}/auth/callback`);
  if ("error" in result) return result.error;
  (await cookies()).set(VERIFIER_COOKIE, result.verifier, cookieOptions(VERIFIER_SECONDS));
  return "sent";
}

/** メールのリンクから戻ってきた人をログインさせる。頼んだのと同じブラウザーでないと失敗する */
export async function finishLogin(code: string): Promise<boolean> {
  const jar = await cookies();
  const verifier = jar.get(VERIFIER_COOKIE)?.value;
  const email = verifier ? await completeLink(code, verifier) : null;
  if (!email) return false;
  await startSession(email);
  jar.delete(VERIFIER_COOKIE);
  return true;
}

export async function signOut(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}
