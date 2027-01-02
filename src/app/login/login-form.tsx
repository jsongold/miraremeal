"use client";

import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { ApiError } from "@/api/call";
import { send } from "@/api/client";
import { useMessages } from "@/lib/i18n/client";
import { afterLogin } from "@/lib/next-path";
import styles from "./login.module.css";

const ERRORS = ["emailMissing", "emailInvalid", "linkInvalid", "rateLimited", "notAllowed", "sendFailed"] as const;
type LoginState = { email: string; sent: boolean; error: (typeof ERRORS)[number] | null };

export function LoginForm({ linkFailed, plan, next }: { linkFailed: boolean; plan: string | null; next: string | null }) {
  const m = useMessages().login;
  const router = useRouter();
  async function login(_: LoginState, form: FormData): Promise<LoginState> {
    const email = String(form.get("email") ?? "").trim();
    try {
      const { signedIn } = await send("POST /login", { body: { email, planId: plan, next } });
      if (!signedIn) return { email, sent: true, error: null };
    } catch (thrown) {
      const code = thrown instanceof ApiError ? thrown.code : "";
      return { email, sent: false, error: ERRORS.find((error) => error === code) ?? "sendFailed" };
    }
    router.push(afterLogin({ plan, next }));
    router.refresh();
    return { email, sent: false, error: null };
  }
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {
    email: "",
    sent: false,
    error: linkFailed ? "linkInvalid" : null,
  });
  return (
    // Show the server's check below the field instead of the browser's popup
    <form className={styles.form} action={action} noValidate>
      <div className={styles.field}>
        <label className="muted" htmlFor="email">{m.email}</label>
        <input
          className={styles.input}
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="name@example.com"
          required
          defaultValue={state.email}
          aria-invalid={state.error !== null}
          aria-describedby={state.error ? "email-error" : undefined}
        />
        {state.error && <p className="error" id="email-error" role="alert">{m[state.error]}</p>}
      </div>
      {state.sent && <p role="status">{m.sent(state.email)}</p>}
      <button className="button" disabled={pending}>{state.sent ? m.resend : plan ? m.submitOrder : m.submit}</button>
    </form>
  );
}
