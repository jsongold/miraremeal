"use client";

import { useActionState } from "react";
import { shopText } from "@/lib/i18n/shop-ja";
import { type Result, verify } from "../actions";
import styles from "../shop.module.css";

export function VerifyForm() {
  const t = shopText.verify;
  const [state, action, pending] = useActionState<Result, FormData>(verify, { ok: true });
  return (
    <form action={action} className={styles.stack}>
      <label className={styles.field}>{t.code}
        <input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={8} required autoFocus /></label>
      {!state.ok && <p className="error" role="alert">{state.message}</p>}
      <button className="button" disabled={pending}>{t.submit}</button>
    </form>
  );
}
