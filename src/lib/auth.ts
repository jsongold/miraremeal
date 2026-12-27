import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { cache } from "react";
import { db } from "./db";
import type { User } from "./types";

// 仮のログイン。メールアドレスだけで入れる。
// Supabase のログインに替えるときは、このファイルの中身だけを差し替える。

const COOKIE = "session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

function secret(): string {
  if (process.env.AUTH_MODE !== "dev" || process.env.VERCEL_ENV === "production") {
    throw new Error("仮のログインは、AUTH_MODE=dev の開発環境でだけ使えます");
  }
  if (!process.env.AUTH_SECRET) throw new Error("AUTH_SECRET が設定されていません");
  return process.env.AUTH_SECRET;
}

function sign(userId: string): string {
  return createHmac("sha256", secret()).update(userId).digest("hex");
}

function verify(value: string): string | null {
  const [userId, signature] = value.split(".");
  if (!userId || !signature) return null;
  const expected = Buffer.from(sign(userId));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual) ? userId : null;
}

export const getUser = cache(async (): Promise<User | null> => {
  const value = (await cookies()).get(COOKIE)?.value;
  const userId = value ? verify(value) : null;
  if (!userId) return null;
  const [user] = await db()<User[]>`select id, email from profiles where id = ${userId}`;
  return user ?? null;
});

/** メールアドレスの会員を探し、いなければ登録して、ログインする */
export async function signIn(email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  const [user] = await db()<{ id: string }[]>`
    insert into profiles (email) values (${normalized})
    on conflict (email) do update set email = excluded.email
    returning id`;
  if (!user) throw new Error("会員を登録できませんでした");
  (await cookies()).set(COOKIE, `${user.id}.${sign(user.id)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.VERCEL === "1",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function signOut(): Promise<void> {
  (await cookies()).delete(COOKIE);
}
