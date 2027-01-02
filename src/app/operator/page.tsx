import type { Metadata } from "next";
import { ja } from "@/lib/i18n/ja";
import { operatorText as t } from "@/lib/i18n/operator-ja";
import { shopText } from "@/lib/i18n/shop-ja";
import { listInquiries } from "@/lib/inquiries";
import { findOrder, getReceived, listAdjustments, listStops, listTargets, requireOperator, SCOPES } from "@/lib/operator";
import { gateway } from "@/lib/payments/gateway";
import { listDue } from "@/lib/sales";
import { logOut } from "../shop/actions";
import styles from "../shop/shop.module.css";
import { OperateForm } from "./operate-form";

export const metadata: Metadata = { title: t.title };
const yen = shopText.yen;
const Reason = () => <label className={styles.field}>{t.reason}<input name="reason" maxLength={500} required /></label>;

/** Everything the operator does by hand, on one page. People are only shown by order number */
export default async function OperatorPage({ searchParams }: PageProps<"/operator">) {
  const [operator, { q }] = await Promise.all([requireOperator(), searchParams]);
  const number = typeof q === "string" ? q.normalize("NFKC").trim().toUpperCase() : "";
  const [inquiries, stops, targets, asked, due, dishes, received] = await Promise.all([
    listInquiries(null), listStops(), listTargets(), listAdjustments(operator), listDue(),
    number ? findOrder(number) : [], number ? getReceived(number) : null,
  ]);
  return (
    <div className={styles.shop} data-shop style={{ gridTemplateColumns: "minmax(0, 1fr)" }}>
      <main className={`${styles.page} ${styles.operator}`}>
        <header className={styles.head}><h1>{t.title}</h1><form action={logOut}><button>{t.logOut}</button></form></header>
        <section className={styles.day}>
          <h2>{t.inquiries.title}</h2>
          {inquiries.length === 0 && <p className="muted">{t.inquiries.none}</p>}
          <ul className={styles.rows}>
            {inquiries.map((i) => (
              <li key={i.id}>
                <div className={styles.grow}>
                  <b>{i.providerName} {shopText.inquiries.kinds[i.kind]} {i.orderNumber && shopText.orders.number(i.orderNumber)}</b>
                  <small>{ja.dateTime(i.createdAt)}</small><p>{i.body}</p>{i.reply && <p>{t.inquiries.replied(i.reply)}</p>}
                </div>
                {!i.reply && (
                  <OperateForm action="reply" id={i.id}>
                    <label className={styles.field}>{t.inquiries.reply}<input name="reply" maxLength={1000} required /></label><button>{t.inquiries.send}</button>
                  </OperateForm>
                )}
              </li>
            ))}
          </ul>
        </section>
        <section className={styles.day}>
          <h2>{t.stops.title}</h2><p className="muted">{t.stops.note}</p>
          <OperateForm action="stop">
            <label className={styles.field}>{t.stops.target}
              <select name="target">
                {SCOPES.map((scope) => (
                  <optgroup key={scope} label={t.stops.scopes[scope]}>
                    {targets.filter((x) => x.scope === scope).map((x) => <option key={x.id} value={`${scope} ${x.id}`}>{x.name ?? t.stops.scopes[scope]}</option>)}
                  </optgroup>
                ))}
              </select></label>
            <Reason /><button className={styles.dark}>{t.stops.add}</button>
          </OperateForm>
          {stops.length === 0 && <p className="muted">{t.stops.none}</p>}
          <ul className={styles.rows}>
            {stops.map((s) => (
              <li key={s.id}>
                <div className={styles.grow}><b>{t.stops.active} {t.stops.scopes[s.scope]} {s.name}</b><small>{ja.dateTime(s.stoppedAt)} {s.reason}</small></div>
                <OperateForm action="lift" id={s.id}><button>{t.stops.lift}</button></OperateForm>
              </li>
            ))}
          </ul>
        </section>
        <section className={styles.day}>
          <h2>{t.order.title}</h2>
          <form className={styles.search} role="search"><input name="q" defaultValue={number} aria-label={t.order.number} placeholder={t.order.number} /><button>{t.order.find}</button></form>
          {number && dishes.length === 0 && <p>{t.order.none}</p>}
          {dishes.length > 0 && (received ? <p>{t.order.received(t.order.methods[received.method], ja.dateTime(received.recordedAt))}</p> : (
            <>
              <p>{t.order.notReceived}</p>
              <div className={styles.actions}>
                {(["cash", "transfer"] as const).map((method) => (
                  <OperateForm key={method} action="received">
                    <input type="hidden" name="number" value={number} /><input type="hidden" name="method" value={method} /><button>{t.order.record(t.order.methods[method])}</button>
                  </OperateForm>
                ))}
              </div>
            </>
          ))}
          <ul className={styles.rows}>
            {dishes.map((d) => (
              <li key={d.rightId}>
                <div className={styles.grow}>
                  <b>{d.name} {yen(d.price)}</b><small>{d.providerName} {ja.dateTime(d.start)} {shopText.orders.status[d.status as keyof typeof shopText.orders.status]}</small>
                </div>
                {d.status !== "refunded" && d.status !== "sold" && <OperateForm action="refund" id={d.rightId}><Reason /><button>{t.order.ask}</button></OperateForm>}
              </li>
            ))}
          </ul>
        </section>
        <section className={styles.day}>
          <h2>{t.money.title}</h2><p className="muted">{t.money.note}</p>
          {asked.length === 0 && <p className="muted">{t.money.none}</p>}
          <ul className={styles.rows}>
            {asked.map((a) => (
              <li key={a.id}>
                <div className={styles.grow}>
                  <b>{t.money.kinds[a.kind]} {a.name} {yen(a.amount)}</b>
                  <small>{a.orderNumber && shopText.orders.number(a.orderNumber)} {ja.dateTime(a.askedAt)} {a.reason}</small>{a.isOwn && <small>{t.money.own}</small>}
                </div>
                {!a.isOwn && <OperateForm action="approve" id={a.id}><button className={styles.dark}>{t.money.approve}</button></OperateForm>}
                <OperateForm action="reject" id={a.id}><button>{t.money.reject}</button></OperateForm>
              </li>
            ))}
          </ul>
          <OperateForm action="shop">
            <label className={styles.field}>{t.money.shop}<select name="id">{due.map((d) => <option key={d.providerId} value={d.providerId}>{d.name}</option>)}</select></label>
            <label className={styles.field}>{t.money.amount}<input name="amount" maxLength={8} required /></label><Reason /><button>{t.money.askShop}</button>
          </OperateForm>
        </section>
        <section className={styles.day}>
          <h2>{t.payouts.title}</h2>{gateway().isMock && <p className="muted">{t.payouts.mock}</p>}
          <ul className={styles.rows}>
            {due.map((d) => (
              <li key={d.providerId}>
                <span className={styles.grow}>{d.name}</span><b>{yen(d.amount)}</b>
                {d.amount > 0 && <OperateForm action="payout" id={d.providerId}><button aria-label={t.payouts.send(d.name)}>{t.payouts.send(d.name)}</button></OperateForm>}
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
