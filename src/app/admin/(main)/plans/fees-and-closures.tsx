"use client";

import { send } from "@/api/client";
import { shopText } from "@/lib/i18n/shop-ja";
import type { Closure, Fee } from "@/lib/plans";
import styles from "../../shop.module.css";
import { type Result, useAsk } from "../../use-ask";

const t = shopText.plans;
const Message = ({ result }: { result: Result | null }) =>
  result?.message ? <p className={result.ok ? "muted" : "error"} role="status">{result.message}</p> : null;

export function Fees({ fees }: { fees: Fee[] }) {
  const { ask, pending, result } = useAsk(Object.fromEntries(fees.map((f) => [f.areaId, t.fee(f.name)])));
  const save = (form: FormData) => ask(async () => {
    const entries = fees.map(({ areaId }) => [areaId, String(form.get(areaId) ?? "").normalize("NFKC").trim()] as const);
    await send("POST /shop/fees", { body: { fees: Object.fromEntries(entries.map(([id, text]) => [id, text === "" ? null : Number(text)])) } });
    return shopText.saved;
  });
  return (
    <form action={save} className={styles.form}>
      <fieldset>
        <legend>{t.fees}</legend>
        <div className={styles.grid}>
          {fees.map(({ areaId, name, fee }) => (
            <label key={`${areaId} ${fee}`} className={styles.field}>{t.fee(name)}<input name={areaId} inputMode="numeric" defaultValue={fee ?? ""} /></label>
          ))}
        </div>
        <Message result={result} />
        <div className={styles.actions}><button disabled={pending} aria-label={`${t.fees} ${shopText.save}`}>{shopText.save}</button></div>
      </fieldset>
    </form>
  );
}

export function Closures({ closures }: { closures: Closure[] }) {
  const { ask, pending, result } = useAsk({ from: t.from, to: t.to });
  const close = (form: FormData) => ask(async () => {
    await send("POST /shop/closures", { body: { from: form.get("from"), to: form.get("to") || form.get("from") } });
    return shopText.saved;
  });
  const open = (id: string) => ask(async () => { await send("DELETE /shop/closures/:id", { params: { id } }); });
  return (
    <form action={close} className={styles.form}>
      <fieldset>
        <legend>{t.closures}</legend>
        {closures.map(({ id, fromDate, toDate, orders }) => {
          const text = fromDate === toDate ? fromDate : `${fromDate}〜${toDate}`;
          return (
            <div key={id} className={styles.actions}>
              <b>{text}</b>{orders > 0 && <span className="error">{t.closureNote(orders)}</span>}
              <button type="button" disabled={pending} aria-label={t.removeClosure(text)} onClick={() => open(id)}>{t.remove}</button>
            </div>
          );
        })}
        <div className={styles.grid}>
          <label className={styles.field}>{t.from}<input type="date" name="from" required /></label>
          <label className={styles.field}>{t.to}<input type="date" name="to" /></label>
        </div>
        <Message result={result} />
        <div className={styles.actions}><button disabled={pending}>{t.addClosure}</button></div>
      </fieldset>
    </form>
  );
}
