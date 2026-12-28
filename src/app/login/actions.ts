"use server";

import { redirect } from "next/navigation";
import { requestLogin } from "@/lib/auth";
import type { SendError } from "@/lib/supabase-login";

export type LoginState = {
  email: string;
  sent: boolean;
  error: "emailMissing" | "emailInvalid" | "linkInvalid" | SendError | null;
};

const EMAIL = /^[\w.!#$%&'*+/=?^`{|}~-]+@[a-z\d-]+(\.[a-z\d-]+)+$/i;

export async function login(_: LoginState, form: FormData): Promise<LoginState> {
  const value = form.get("email");
  const email = typeof value === "string" ? value.trim() : "";
  if (!email) return { email, sent: false, error: "emailMissing" };
  if (email.length > 254 || !EMAIL.test(email)) return { email, sent: false, error: "emailInvalid" };
  const result = await requestLogin(email).catch((error: unknown) => {
    console.error(error);
    return "sendFailed" as const;
  });
  if (result === "signedIn") redirect("/me");
  return result === "sent" ? { email, sent: true, error: null } : { email, sent: false, error: result };
}
