"use client";

import { send } from "@/api/client";
import { ja } from "@/lib/i18n/ja";
import { shopText } from "@/lib/i18n/shop-ja";
import type { Inquiry } from "@/lib/inquiries";
import styles from "../../shop.module.css";
import { useAsk } from "../../use-ask";

const t = shopText.inquiries;

export function Inquiries({ inquiries }: { inquiries: Inquiry[] }) {
  const { ask, pending, result } = useAsk(t as never);
  const post = (form: FormData) => ask(async () => { await send("POST /shop/inquiries", { body: Object.fromEntries(form) }); return t.sent; });
  return (
    <section className={styles.day}>
      <h2>{t.title}</h2>
      <form action={post} className={styles.form}>
        <div className={styles.grid}>
          <label className={styles.field}>{t.kind}
            <select name="kind">{Object.entries(t.kinds).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
          <label className={styles.field}>{t.number}<input name="number" maxLength={12} autoComplete="off" /></label>
        </div>
        <label className={styles.field}>{t.body}<textarea name="body" rows={3} maxLength={1000} required /></label>
        <p className="muted">{t.privacy}</p>
        {result?.message && <p className={result.ok ? "muted" : "error"} role="status">{result.message}</p>}
        <div className={styles.actions}><button disabled={pending}>{t.send}</button></div>
      </form>
      <ul className={styles.rows}>
        {inquiries.map((i) => (
          <li key={i.id}><div className={styles.grow}>
            <b>{t.kinds[i.kind]} {i.orderNumber && shopText.orders.number(i.orderNumber)}</b>
            <small>{ja.dateTime(i.createdAt)}</small><p>{i.body}</p><p>{i.reply ? t.reply(i.reply) : t.waiting}</p>
          </div></li>
        ))}
      </ul>
    </section>
  );
}
