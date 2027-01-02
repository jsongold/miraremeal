"use client";

import { useActionState, useTransition } from "react";
import { shopText } from "@/lib/i18n/shop-ja";
import type { Closure, Fee } from "@/lib/plans";
import type { Result } from "../../actions";
import { closeShop, openShop, saveFees } from "../../plan-actions";
import styles from "../../shop.module.css";

const t = shopText.plans;
const Message = ({ result }: { result: Result | null }) =>
  result?.message ? <p className={result.ok ? "muted" : "error"} role="status">{result.message}</p> : null;

export function Fees({ fees }: { fees: Fee[] }) {
  const [result, action, pending] = useActionState<Result | null, FormData>(saveFees, null);
  return (
    <form action={action} className={styles.form}>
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
  const [result, action, pending] = useActionState<Result | null, FormData>(closeShop, null);
  const [removing, start] = useTransition();
  return (
    <form action={action} className={styles.form}>
      <fieldset>
        <legend>{t.closures}</legend>
        {closures.map(({ id, fromDate, toDate, orders }) => {
          const text = fromDate === toDate ? fromDate : `${fromDate}〜${toDate}`;
          return (
            <div key={id} className={styles.actions}>
              <b>{text}</b>{orders > 0 && <span className="error">{t.closureNote(orders)}</span>}
              <button type="button" disabled={removing} aria-label={t.removeClosure(text)} onClick={() => start(async () => { await openShop(id); })}>{t.remove}</button>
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
