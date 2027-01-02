"use client";

import { send } from "@/api/client";
import { shopText } from "@/lib/i18n/shop-ja";
import type { ResaleTerms } from "@/lib/sales";
import styles from "../../shop.module.css";
import { useAsk } from "../../use-ask";

const t = shopText.sales;

export function ResaleTermsForm({ terms }: { terms: ResaleTerms }) {
  const { ask, pending, result } = useAsk({ closeHours: t.close });
  const save = (form: FormData) => ask(async () => {
    await send("POST /shop/resale-terms", { body: { allowed: form.get("allowed") === "on", closeHours: Number(form.get("hours")) } });
    return shopText.saved;
  });
  return (
    <form action={save} className={styles.form} key={`${terms.resaleAllowed} ${terms.resaleCloseHours}`}>
      <label className={styles.check}><input type="checkbox" name="allowed" defaultChecked={terms.resaleAllowed} />{t.allowed}</label>
      <label className={styles.field}>{t.close}<input name="hours" type="number" min={0} max={72} defaultValue={terms.resaleCloseHours} required /></label>
      {result?.message && <p className={result.ok ? "muted" : "error"} role="status">{result.message}</p>}
      <div className={styles.actions}><button disabled={pending}>{shopText.save}</button></div>
    </form>
  );
}
