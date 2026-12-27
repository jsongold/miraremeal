"use client";

import { useActionState } from "react";
import { useMessages } from "@/lib/i18n/client";
import { login } from "./actions";
import styles from "./login.module.css";

export function LoginForm() {
  const m = useMessages().login;
  const [state, action, pending] = useActionState(login, { email: "", error: null });
  return (
    // ブラウザの吹き出しではなく、サーバーで確かめた結果を欄の下に出す
    <form className={styles.form} action={action} noValidate>
      <div className={styles.field}>
        <label className="muted" htmlFor="email">{m.email}</label>
        <input
          className={styles.input}
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={state.email}
          aria-invalid={state.error !== null}
          aria-describedby={state.error ? "email-error" : undefined}
        />
        {state.error && <p className="error" id="email-error" role="alert">{m[state.error]}</p>}
      </div>
      <button className="button" disabled={pending}>{m.submit}</button>
    </form>
  );
}
