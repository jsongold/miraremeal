"use client";

import { useActionState } from "react";
import { shopText } from "@/lib/i18n/shop-ja";
import type { ResaleTerms } from "@/lib/sales";
import type { Result } from "../../actions";
import { saveResale } from "../../order-actions";
import styles from "../../shop.module.css";

const t = shopText.sales;

export function ResaleTermsForm({ terms }: { terms: ResaleTerms }) {
  const [result, action, pending] = useActionState<Result | null, FormData>(saveResale, null);
  return (
    <form action={action} className={styles.form} key={`${terms.resaleAllowed} ${terms.resaleCloseHours}`}>
      <label className={styles.check}><input type="checkbox" name="allowed" defaultChecked={terms.resaleAllowed} />{t.allowed}</label>
      <label className={styles.field}>{t.close}<input name="hours" inputMode="numeric" defaultValue={terms.resaleCloseHours} required /></label>
      {result?.message && <p className={result.ok ? "muted" : "error"} role="status">{result.message}</p>}
      <div className={styles.actions}><button disabled={pending}>{shopText.save}</button></div>
    </form>
  );
}
