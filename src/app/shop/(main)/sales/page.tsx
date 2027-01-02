import type { Metadata } from "next";
import Link from "next/link";
import { jstDate } from "@/lib/dates";
import { ja } from "@/lib/i18n/ja";
import { shopText } from "@/lib/i18n/shop-ja";
import { addMonths, parseMonth } from "@/lib/order-views";
import { gateway } from "@/lib/payments/gateway";
import { getResaleTerms, listDue, listPayouts, listSales, listShopListings } from "@/lib/sales";
import { requireShop } from "@/lib/shop";
import styles from "../../shop.module.css";
import { ResaleTermsForm } from "./resale-terms";

const t = shopText.sales;
const yen = shopText.yen;
export const metadata: Metadata = { title: t.title };

export default async function SalesPage({ searchParams }: PageProps<"/shop/sales">) {
  const [{ providerId }, params] = await Promise.all([requireShop(), searchParams]);
  const month = parseMonth(params.month, jstDate(new Date()));
  const [sales, payouts, due, terms, listings] = await Promise.all([
    listSales(providerId, month), listPayouts(providerId), listDue(providerId), getResaleTerms(providerId), listShopListings(providerId),
  ]);
  return (
    <main className={styles.page}>
      <header className={styles.head}><h1>{t.title}</h1></header>
      {gateway().isMock && <p className={styles.notice}>{t.mock}</p>}
      <nav className={styles.tools} aria-label={t.month(month)}>
        <div className={styles.tabs}><Link href={`/shop/sales?month=${addMonths(month, -1)}`}>{t.previous}</Link><Link href={`/shop/sales?month=${addMonths(month, 1)}`}>{t.next}</Link></div>
      </nav>
      <ul className={styles.counts}>
        <li><span>{t.month(month)} {t.total}</span><b>{yen(sales.reduce((sum, s) => sum + s.amount, 0))}</b></li>
        <li><span>{t.due}<br /><small className="muted">{t.dueNote}</small></span><b>{yen(Math.max(0, due[0]?.amount ?? 0))}</b></li>
      </ul>
      <section className={styles.day}>
        <h2>{t.lines}</h2>
        {sales.length === 0 && <p className="muted">{t.none}</p>}
        <ul className={styles.rows}>
          {sales.map((s) => (
            <li key={s.id}>
              <div className={styles.grow}>
                <b>{t.kinds[s.kind]} {s.kind === "payment" && s.note === "shipping" ? t.shipping : s.name}</b>
                <small>{ja.dateTime(s.at)} {s.number && shopText.orders.number(s.number)}</small>
                {s.price !== null && <small>{t.fee(yen(s.price), yen(s.price - s.amount))}</small>}
                {s.kind !== "payment" && s.note && <small>{s.note}</small>}
              </div>
              <b>{yen(s.amount)}</b>
            </li>
          ))}
        </ul>
      </section>
      <section className={styles.day}>
        <h2>{t.payouts}</h2>
        {payouts.length === 0 && <p className="muted">{t.noPayouts}</p>}
        <ul className={styles.rows}>{payouts.map((p) => <li key={p.id}><span className={styles.grow}>{ja.dateTime(p.at)}</span><b>{yen(p.amount)}</b></li>)}</ul>
      </section>
      <section className={styles.day}>
        <h2>{t.resale}</h2>
        <p className="muted">{t.resaleNote}</p>
        <ResaleTermsForm terms={terms} />
        {listings.length === 0 && <p className="muted">{t.noListings}</p>}
        <ul className={styles.rows}>
          {listings.map((l) => (
            <li key={l.id}>
              <div className={styles.grow}><b>{l.name}</b><small>{ja.dateTime(l.start)} {shopText.orders.number(l.number)}</small></div>
              <span className={styles.status} data-status={l.status === "sold" ? "published" : undefined}>{t.listing[l.status]}</span>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
