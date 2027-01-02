import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { cache } from "react";
import { db } from "./db";
import { isId } from "./ids";
import { pagePath } from "./next-path";
import { movePlan } from "./proposals";
import { completeLink, type SendError, sendLink } from "./supabase-login";
import type { User } from "./types";

// Login. Supabase verifies the email address, and we keep the session in a signed cookie.
// AUTH_MODE=dev turns on a temporary login that skips the verification.

const SESSION_COOKIE = "session";
const SESSION_SECONDS = 60 * 60 * 24 * 30;
const VERIFIER_COOKIE = "login-verifier";
/** What to open after the email link: the ID of a plan to review, or a page */
const NEXT_COOKIE = "login-next";
const VERIFIER_SECONDS = 60 * 60;

export function isDevLogin(): boolean {
  if (process.env.AUTH_MODE !== "dev") return false;
  if (process.env.VERCEL) throw new Error("The temporary login only works in local development");
  return true;
}

/** Whether a program sent BATCH_SECRET. Local development needs no secret, and without one nobody gets in elsewhere */
export function isProgram(authorization: string | null): boolean {
  const secret = process.env.BATCH_SECRET;
  if (!secret) return isDevLogin();
  const [given, wanted] = [Buffer.from(authorization ?? ""), Buffer.from(`Bearer ${secret}`)];
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

// Guests and members are signed differently, so a guest cookie cannot be used to log in as the member after signup
// "shop" is for the cookie that says a member has also passed the second step
type SessionKind = "guest" | "member" | "shop";

/** expires is the last valid time in seconds since 1970. It is signed so that a copied cookie does not work forever */
function sign(userId: string, expires: string, kind: SessionKind): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set");
  return createHmac("sha256", secret).update(`${kind}:${userId}:${expires}`).digest("hex");
}

function verify(value: string, kinds: readonly SessionKind[] = ["member", "guest"]): { userId: string; kind: SessionKind } | null {
  const [userId, expires, signature] = value.split(".");
  if (!userId || !expires || !signature || !(Number(expires) * 1000 > Date.now())) return null;
  const actual = Buffer.from(signature);
  for (const kind of kinds) {
    const expected = Buffer.from(sign(userId, expires, kind));
    if (expected.length === actual.length && timingSafeEqual(expected, actual)) return { userId, kind };
  }
  return null;
}

async function readUser(value?: string): Promise<User | null> {
  value ??= (await cookies()).get(SESSION_COOKIE)?.value;
  const session = value ? verify(value) : null;
  if (!session) return null;
  const [user] = await db()<User[]>`select id, email from profiles where id = ${session.userId}`;
  if (!user || (user.email === null) !== (session.kind === "guest")) return null;
  return user;
}

/** The current user, including guests who have not signed up */
export const getUser = cache(() => readUser());

/** Who sent a request, from its Cookie header. Used by the API */
export async function readSession(header: string): Promise<{ user: User; passedSecondStep: boolean } | null> {
  const jar = new Map(header.split(";").map((part) => part.trim().split("=", 2) as [string, string]));
  const user = await readUser(jar.get(SESSION_COOKIE) ?? "");
  return user && { user, passedSecondStep: verify(jar.get(SHOP_COOKIE) ?? "", ["shop"])?.userId === user.id };
}

function cookieOptions(maxAge: number) {
  // The link is opened from an email, so a strict cookie would not be sent
  return { httpOnly: true, sameSite: "lax", secure: Boolean(process.env.VERCEL), path: "/", maxAge } as const;
}

async function setSession(userId: string, kind: SessionKind): Promise<void> {
  const expires = String(Math.floor(Date.now() / 1000) + SESSION_SECONDS);
  (await cookies()).set(SESSION_COOKIE, `${userId}.${expires}.${sign(userId, expires, kind)}`, cookieOptions(SESSION_SECONDS));
}

const SHOP_COOKIE = "shop";
const SHOP_SECONDS = 60 * 60 * 12;

/** Remembers in this browser that the member has passed the second step */
export async function rememberSecondStep(userId: string): Promise<void> {
  const expires = String(Math.floor(Date.now() / 1000) + SHOP_SECONDS);
  (await cookies()).set(SHOP_COOKIE, `${userId}.${expires}.${sign(userId, expires, "shop")}`, cookieOptions(SHOP_SECONDS));
}

/** Creates a guest, so that preferences and the chat stay in this browser until signup */
export async function startGuest(): Promise<User> {
  const [user] = await db()<User[]>`insert into profiles default values returning id, email`;
  if (!user) throw new Error("Could not create the user");
  await setSession(user.id, "guest");
  return user;
}

/**
 * Logs in as the member who owns a verified email address.
 * A new address signs up and keeps the preferences and chat from before.
 * A known address keeps only the plan that was about to be ordered.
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
  if (!user) throw new Error("Could not register the member");
  if (!upgraded && guestId !== null && planId !== null) await movePlan(guestId, user.id, planId);
  await setSession(user.id, "member");
}

function siteUrl(): string {
  if (process.env.SITE_URL) return process.env.SITE_URL;
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (!host) throw new Error("SITE_URL is not set");
  return `https://${host}`;
}

/**
 * Emails a login link. The temporary login skips the email and logs in right away.
 * planId is the plan of someone who signs up while ordering, and next the page to return to
 */
export async function requestLogin(
  email: string, planId: string | null = null, next: string | null = null,
): Promise<"signedIn" | "sent" | SendError> {
  if (isDevLogin()) {
    await startSession(email, planId);
    return "signedIn";
  }
  const result = await sendLink(email, `${siteUrl()}/auth/callback`);
  if ("error" in result) return result.error;
  const jar = await cookies();
  jar.set(VERIFIER_COOKIE, result.verifier, cookieOptions(VERIFIER_SECONDS));
  const after = planId ?? next;
  if (after) jar.set(NEXT_COOKIE, after, cookieOptions(VERIFIER_SECONDS));
  else jar.delete(NEXT_COOKIE);
  return "sent";
}

/**
 * Logs in someone who came back from the email link. done is false unless it is the browser that asked for the link.
 * plan or next is what they wanted to open. Users can change these, so the one who uses them checks them
 */
export async function finishLogin(code: string | null): Promise<{ done: boolean; plan: string | null; next: string | null }> {
  const jar = await cookies();
  const verifier = jar.get(VERIFIER_COOKIE)?.value;
  const stored = jar.get(NEXT_COOKIE)?.value;
  const plan = isId(stored) ? stored : null;
  const wanted = { plan, next: pagePath(stored) };
  const email = code && verifier ? await completeLink(code, verifier) : null;
  if (!email) return { done: false, ...wanted };
  await startSession(email, plan);
  jar.delete(VERIFIER_COOKIE);
  jar.delete(NEXT_COOKIE);
  return { done: true, ...wanted };
}

export async function signOut(): Promise<void> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  jar.delete(SHOP_COOKIE);
}
