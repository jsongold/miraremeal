import type { Metadata } from "next";
import Link from "next/link";
import { jstDate } from "@/lib/dates";
import { ja } from "@/lib/i18n/ja";
import { shopText } from "@/lib/i18n/shop-ja";
import { listAllergens } from "@/lib/preferences";
import { requireShop } from "@/lib/shop";
import { countNewOrders, listShopOrders, type ShopOrder } from "@/lib/shop-orders";
import styles from "../../shop.module.css";
import { MarkSeen, MoveButton } from "./order-buttons";

const t = shopText.orders;
export const metadata: Metadata = { title: t.title };

/** How many of each dish, for a day or for one time */
function Counts({ orders }: { orders: ShopOrder[] }) {
  return (
    <ul className={styles.counts}>
      {[...Map.groupBy(orders, (o) => o.name)].map(([name, of]) => <li key={name}><span>{name}</span><b>{t.count(of.length)}</b></li>)}
    </ul>
  );
}

export default async function ShopOrdersPage({ searchParams }: PageProps<"/shop/orders">) {
  const [{ providerId, userId }, { q }] = await Promise.all([requireShop(), searchParams]);
  const now = new Date();
  const word = typeof q === "string" ? q.normalize("NFKC").trim().toUpperCase() : "";
  const [all, fresh, allergens] = await Promise.all([listShopOrders(providerId, jstDate(now)), countNewOrders(userId), listAllergens("ja")]);
  const names = new Map(allergens.map((a) => [a.id, a.name]));
  const shown = word ? all.filter((o) => o.number?.includes(word)) : all;
  return (
    <main className={styles.page}>
      <header className={styles.head}>
        <h1>{t.title}</h1><Link className={styles.dark} href="/shop/handover">{t.hand}</Link>
      </header>
      {fresh > 0 && <><p className={styles.notice} role="status">{t.fresh(fresh)}</p><MarkSeen key={fresh} /></>}
      <form className={styles.search} role="search">
        <input name="q" defaultValue={word} aria-label={t.search} placeholder={t.search} /><button>{shopText.dishes.find}</button>
      </form>
      {shown.length === 0 && <p className="muted">{t.none}</p>}
      {[...Map.groupBy(shown, (o) => o.date)].map(([date, day]) => (
        <section key={date} className={styles.day}>
          <h2>{ja.date(date)}</h2>
          {!word && <><h3>{t.toMake}</h3><Counts orders={day} /></>}
          {[...Map.groupBy(day, (o) => `${o.method} ${o.start.toISOString()}`)].map(([key, slot]) => {
            const { method, start, end } = slot[0]!;
            const last = slot.reduce<Date | null>((max, o) => (o.deadline && (!max || o.deadline > max) ? o.deadline : max), null);
            return (
              <div key={key} className={styles.slot}>
                <h3>{shopText.plans.methods[method]} {ja.orders.window(start, end)}</h3>
                <p className="muted">{last && last > now ? t.open(ja.dateTime(last)) : t.fixed} {t.done(slot.filter((o) => o.status === "received").length, slot.length)}</p>
                {!word && <Counts orders={slot} />}
                <ul className={styles.rows}>
                  {[...Map.groupBy(slot, (o) => o.number ?? o.rightId)].map(([number, of]) => {
                    const waiting = of.filter((o) => o.status === "valid").map((o) => o.rightId);
                    const sent = of.filter((o) => o.status === "shipped").map((o) => o.rightId);
                    const { address } = of[0]!;
                    return (
                      <li key={number}>
                        <div className={styles.grow}>
                          <b>{t.number(of[0]!.number)}</b>
                          {of.map((o) => (
                            <div key={o.rightId} className={styles.line}>
                              <span>{o.name}<small>{t.allergens(o.allergens.map((id) => names.get(id) ?? id).join("、"))}</small></span>
                              <span className={styles.status} data-status={o.status === "received" ? "published" : undefined}>
                                {o.status === "valid" && method === "pickup" && end < now ? t.late : t.status[o.status as keyof typeof t.status]}
                              </span>
                            </div>
                          ))}
                          {address ? <small>〒{address.postalCode} {address.address} {address.building}</small>
                            : of[0]!.method === "delivery" && <small>{t.addressLater}</small>}
                        </div>
                        {method === "delivery" && waiting.length > 0 && <MoveButton number={number} ids={waiting} to="shipped" />}
                        {method === "delivery" && sent.length > 0 && <MoveButton number={number} ids={sent} to="received" />}
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </section>
      ))}
    </main>
  );
}
