"use client";

import { useActionState } from "react";
import { useMessages } from "@/lib/i18n/client";
import { login, type LoginState } from "./actions";
import styles from "./login.module.css";

export function LoginForm({ linkFailed, plan }: { linkFailed: boolean; plan: string | null }) {
  const m = useMessages().login;
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {
    email: "",
    sent: false,
    error: linkFailed ? "linkInvalid" : null,
  });
  return (
    // Show the server's check below the field instead of the browser's popup
    <form className={styles.form} action={action} noValidate>
      {plan && <input type="hidden" name="plan" value={plan} />}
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
