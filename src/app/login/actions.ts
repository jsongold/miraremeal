"use server";

import { redirect } from "next/navigation";
import { signIn } from "@/lib/auth";

export type LoginState = { email: string; error: string | null };

const EMAIL = /^[\w.!#$%&'*+/=?^`{|}~-]+@[a-z\d-]+(\.[a-z\d-]+)+$/i;

export async function login(_: LoginState, form: FormData): Promise<LoginState> {
  const value = form.get("email");
  const email = typeof value === "string" ? value.trim() : "";
  if (!email) return { email, error: "メールアドレスを入れてください。" };
  if (email.length > 254 || !EMAIL.test(email)) {
    return { email, error: "メールアドレスを、name@example.com のような形で、半角で入れてください。" };
  }
  await signIn(email);
  redirect("/");
}
