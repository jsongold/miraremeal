import Link from "next/link";
import { MealImage } from "@/components/cards/meal-row";
import { addDays } from "@/lib/dates";
import type { Messages } from "@/lib/i18n/messages";
import { byEatingDay, byReceiving, type Right } from "@/lib/order-views";
import { ResaleButton } from "./resale-button";
import styles from "./orders.module.css";

function RightRow({ right, children, m, resale }: { right: Right; resale: boolean; children: React.ReactNode; m: Messages }) {
  const { item } = right;
  return (
    <li className={styles.right}>
      <MealImage src={item.image} width={72} />
      <div className={styles.text}>
        <span className={styles.status}>{m.orders.status[right.status]}{right.number && ` ${m.orders.number(right.number)}`}</span>
        <Link href={`/items/${right.offerId}`}>{item.name}</Link>
        <div className="muted">{children}</div>
        {item.method === "pickup" && right.status === "valid" && right.number && (
          <Link className={styles.link} href={`/orders/pickup/${right.id}`}>{m.orders.pickup.open}</Link>
        )}
        {resale && (right.canResell || right.status === "on_sale") && <ResaleButton rightId={right.id} price={item.price} onSale={right.status === "on_sale"} />}
        {item.needsCooking && (
          <details className={styles.steps}>
            <summary>{m.orders.cookingSteps}</summary>
            <ol>{item.cookingSteps.map((step) => <li key={step}>{step}</li>)}</ol>
            <p>{m.cards.cookThrough}</p>
          </details>
        )}
      </div>
    </li>
  );
}

function Eating({ rights, m, resale }: { rights: Right[]; resale: boolean; m: Messages }) {
  return byEatingDay(rights).map((week) => (
    <section key={week.weekStart} className={styles.group}>
      <h2>{m.orders.span(week.weekStart, addDays(week.weekStart, 6))}</h2>
      {week.days.map((day) => (
        <div key={day.date} className="card">
          <h3 className={styles.cardTitle}>{m.date(day.date)}</h3>
          <ul className={styles.rows}>
            {day.rights.map((right) => (
              <RightRow key={right.id} right={right} m={m} resale={resale}>
                <p>{right.item.level === 4 ? m.cards.fresh : m.item.effort(right.item)}</p>
                <p>{m.orders.from(right.item.providerName, right.item.method)}</p>
                <p>{m.orders.window(right.item.pickupStart, right.item.pickupEnd)}</p>
              </RightRow>
            ))}
          </ul>
          <p className={`muted ${styles.total}`}>
            {m.orders.dayTotal(Math.round(day.kcal), Math.round(day.protein), day.salt.toFixed(1))}
          </p>
        </div>
      ))}
      <p>{m.orders.weekTotal(week.count, m.yen(week.price), m.orders.work(week.minutes))}</p>
    </section>
  ));
}

function Receiving({ rights, m, resale }: { rights: Right[]; resale: boolean; m: Messages }) {
  return byReceiving(rights).map((group) => {
    const { item } = group[0]!;
    return (
      <section key={group[0]!.id} className="card">
        <h2 className={styles.receiving}>
          {m.orders.window(item.pickupStart, item.pickupEnd)}
          <span className="muted">{m.orders.from(item.providerName, item.method)}</span>
        </h2>
        <ul className={styles.rows}>
          {group.map((right) => (
            <RightRow key={right.id} right={right} m={m} resale={resale}>
              <p>{right.item.level === 4 ? m.cards.fresh : m.orders.keep[right.item.storageId]}</p>
              <p>{m.orders.consumeBy(m.dateTime(right.item.consumeBy))}</p>
              <p>{m.orders.eatAt(right.date)}</p>
            </RightRow>
          ))}
        </ul>
      </section>
    );
  });
}

/** Ordered dishes still to be eaten */
export function OrderedView({ rights, receiving, m, resale, credit }: { rights: Right[]; receiving: boolean; resale: boolean; credit: number; m: Messages }) {
  const others = resale && (
    <div>
      <Link className={styles.link} href="/resale">{m.resale.open}</Link>
      {credit > 0 && <p>{m.resale.credit(m.yen(credit))}</p>}
    </div>
  );
  if (rights.length === 0) return <>{others}<div><p>{m.orders.noOrders}</p><p className="muted">{m.orders.orderLater}</p></div></>;
  return (
    <>
      {others}
      <Link className={styles.link} href={`/orders?view=ordered${receiving ? "" : "&by=receive"}`}>
        {receiving ? m.orders.byEating : m.orders.byReceiving}
      </Link>
      {receiving ? <Receiving rights={rights} m={m} resale={resale} /> : <Eating rights={rights} m={m} resale={resale} />}
    </>
  );
}
