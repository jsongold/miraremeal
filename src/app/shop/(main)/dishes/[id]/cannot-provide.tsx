"use client";

import { useState } from "react";
import { send } from "@/api/client";
import { ja } from "@/lib/i18n/ja";
import { shopText } from "@/lib/i18n/shop-ja";
import type { Affected } from "@/lib/refunds";
import styles from "../../../shop.module.css";
import { useAsk } from "../../../use-ask";

const t = shopText.cannot;

/** The orders that are hit when the dish cannot be made, and the way to cancel and refund them */
export function CannotProvide({ affected }: { affected: Affected[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const { ask, pending, result, setResult } = useAsk();
  return (
    <section className={styles.day}>
      <h2>{t.title}</h2>
      <p className="muted">{affected.length > 0 ? t.note : t.none} {t.stopNote}</p>
      {result?.message && <p className={result.ok ? styles.ok : "error"} role="status">{result.message}</p>}
      <ul className={styles.rows}>
        {affected.map(({ offerId, method, start: from, end, count, numbers }) => (
          <li key={offerId}>
            <div className={styles.grow}>
              <b>{shopText.plans.methods[method]} {ja.orders.window(from, end)}</b><small>{t.affected(count, numbers?.join("、") ?? "")}</small>
            </div>
            {open === offerId ? (
              <form className={styles.stack} onSubmit={(event) => {
                event.preventDefault();
                const reason = String(new FormData(event.currentTarget).get("reason") ?? "");
                ask(async () => {
                  const { count } = await send("POST /shop/offers/:id/cancel", { params: { id: offerId }, body: { reason } });
                  setOpen(null);
                  return t.done(count);
                });
              }}>
                <label className={styles.field}>{t.reason}<input name="reason" maxLength={200} required /></label>
                <div className={styles.actions}>
                  <button className={styles.dark} disabled={pending}>{t.confirm}</button>
                  <button type="button" disabled={pending} onClick={() => setOpen(null)}>{shopText.cancel}</button>
                </div>
              </form>
            ) : <button onClick={() => { setOpen(offerId); setResult(null); }}>{t.open(count)}</button>}
          </li>
        ))}
      </ul>
    </section>
  );
}
