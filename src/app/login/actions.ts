"use server";

import { redirect } from "next/navigation";
import { signIn } from "@/lib/auth";

export type LoginState = { email: string; error: "emailMissing" | "emailInvalid" | null };

const EMAIL = /^[\w.!#$%&'*+/=?^`{|}~-]+@[a-z\d-]+(\.[a-z\d-]+)+$/i;

export async function login(_: LoginState, form: FormData): Promise<LoginState> {
  const value = form.get("email");
  const email = typeof value === "string" ? value.trim() : "";
  if (!email) return { email, error: "emailMissing" };
  if (email.length > 254 || !EMAIL.test(email)) {
    return { email, error: "emailInvalid" };
  }
  await signIn(email);
  redirect("/");
}
