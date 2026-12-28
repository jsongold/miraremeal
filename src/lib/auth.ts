import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { cache } from "react";
import { db } from "./db";
import { isId } from "./ids";
import { movePlan } from "./proposals";
import { completeLink, type SendError, sendLink } from "./supabase-login";
import type { User } from "./types";

// ログイン。メールアドレスの確認は Supabase に任せ、ログインの状態は署名した Cookie で持つ。
// AUTH_MODE=dev のときは、確認なしで入れる仮のログインになる。

const SESSION_COOKIE = "session";
const SESSION_SECONDS = 60 * 60 * 24 * 30;
const VERIFIER_COOKIE = "login-verifier";
/** 登録したあとに確認する献立 */
const PLAN_COOKIE = "login-plan";
const VERIFIER_SECONDS = 60 * 60;

export function isDevLogin(): boolean {
  if (process.env.AUTH_MODE !== "dev") return false;
  if (process.env.VERCEL) throw new Error("仮のログインは、手元の開発環境でだけ使えます");
  return true;
}

// 登録前と登録後で、署名を分ける。登録前の Cookie を、登録したあとのログインに使えないようにするため
type SessionKind = "guest" | "member";

/** expires は、使える最後の時刻（1970年からの秒）。Cookie を写し取られても、いつまでも使われないように署名に含める */
function sign(userId: string, expires: string, kind: SessionKind): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET が設定されていません");
  return createHmac("sha256", secret).update(`${kind}:${userId}:${expires}`).digest("hex");
}

function verify(value: string): { userId: string; kind: SessionKind } | null {
  const [userId, expires, signature] = value.split(".");
  if (!userId || !expires || !signature || !(Number(expires) * 1000 > Date.now())) return null;
  const actual = Buffer.from(signature);
  for (const kind of ["member", "guest"] as const) {
    const expected = Buffer.from(sign(userId, expires, kind));
    if (expected.length === actual.length && timingSafeEqual(expected, actual)) return { userId, kind };
  }
  return null;
}

async function readUser(): Promise<User | null> {
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  const session = value ? verify(value) : null;
  if (!session) return null;
  const [user] = await db()<User[]>`select id, email from profiles where id = ${session.userId}`;
  if (!user || (user.email === null) !== (session.kind === "guest")) return null;
  return user;
}

/** 今の利用者。会員登録の前の人も含む */
export const getUser = cache(readUser);

function cookieOptions(maxAge: number) {
  // リンクはメールから開くので、strict では Cookie が届かない
  return { httpOnly: true, sameSite: "lax", secure: Boolean(process.env.VERCEL), path: "/", maxAge } as const;
}

async function setSession(userId: string, kind: SessionKind): Promise<void> {
  const expires = String(Math.floor(Date.now() / 1000) + SESSION_SECONDS);
  (await cookies()).set(SESSION_COOKIE, `${userId}.${expires}.${sign(userId, expires, kind)}`, cookieOptions(SESSION_SECONDS));
}

/** 会員登録の前の利用者を作る。好みと会話を、登録するまでこのブラウザーで続けられるようにする */
export async function startGuest(): Promise<User> {
  const [user] = await db()<User[]>`insert into profiles default values returning id, email`;
  if (!user) throw new Error("利用者を作れませんでした");
  await setSession(user.id, "guest");
  return user;
}

/**
 * 本人と確かめたメールアドレスの会員として、ログインする。
 * 初めてのアドレスなら、登録前の好みと会話をそのまま引き継いで登録する。
 * 登録済みのアドレスなら、注文しようとしていた献立だけを引き継ぐ。
 */
async function startSession(address: string, planId: string | null): Promise<void> {
  const email = address.trim().toLowerCase();
  const current = await readUser();
  const guestId = current?.email === null ? current.id : null;
  const [upgraded] = guestId === null ? [] : await db()<{ id: string }[]>`
    update profiles set email = ${email}
    where id = ${guestId} and email is null
      and not exists (select 1 from profiles where email = ${email})
    returning id`;
  const [user] = upgraded ? [upgraded] : await db()<{ id: string }[]>`
    insert into profiles (email) values (${email})
    on conflict (email) do update set email = excluded.email
    returning id`;
  if (!user) throw new Error("会員を登録できませんでした");
  if (!upgraded && guestId !== null && planId !== null) await movePlan(guestId, user.id, planId);
  await setSession(user.id, "member");
}

function siteUrl(): string {
  if (process.env.SITE_URL) return process.env.SITE_URL;
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (!host) throw new Error("SITE_URL が設定されていません");
  return `https://${host}`;
}

/**
 * ログイン用のリンクをメールで送る。仮のログインでは、送らずにそのままログインする。
 * planId は、注文の途中で登録する人の献立
 */
export async function requestLogin(
  email: string, planId: string | null = null,
): Promise<"signedIn" | "sent" | SendError> {
  if (isDevLogin()) {
    await startSession(email, planId);
    return "signedIn";
  }
  const result = await sendLink(email, `${siteUrl()}/auth/callback`);
  if ("error" in result) return result.error;
  const jar = await cookies();
  jar.set(VERIFIER_COOKIE, result.verifier, cookieOptions(VERIFIER_SECONDS));
  if (planId) jar.set(PLAN_COOKIE, planId, cookieOptions(VERIFIER_SECONDS));
  else jar.delete(PLAN_COOKIE);
  return "sent";
}

/** メールのリンクから戻ってきた人をログインさせる。頼んだのと同じブラウザーでないと失敗し、null を返す */
export async function finishLogin(code: string): Promise<{ planId: string | null } | null> {
  const jar = await cookies();
  const verifier = jar.get(VERIFIER_COOKIE)?.value;
  const email = verifier ? await completeLink(code, verifier) : null;
  if (!email) return null;
  // 利用者が書き換えられる値なので、番号の形だけを通す。持ち主は、使うところで確かめる
  const stored = jar.get(PLAN_COOKIE)?.value;
  const planId = isId(stored) ? stored : null;
  await startSession(email, planId);
  jar.delete(VERIFIER_COOKIE);
  jar.delete(PLAN_COOKIE);
  return { planId };
}

export async function signOut(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}
