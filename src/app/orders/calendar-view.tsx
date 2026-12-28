import Link from "next/link";
import { MealImage } from "@/components/cards/meal-row";
import { Icon } from "@/components/icon";
import { monthAndDay } from "@/lib/dates";
import type { Messages } from "@/lib/i18n/messages";
import {
  addMonths, calendarEntries, type CalendarEntry, type Month, monthDays, monthOf, parseMonth, type Right,
} from "@/lib/order-views";
import type { DateString, Plan } from "@/lib/types";
import styles from "./orders.module.css";

function Entry({ entry, now, m }: { entry: CalendarEntry; now: Date; m: Messages }) {
  const { right, deadline } = entry;
  const href = right ? `/items/${right.offerId}` : `/chat/${entry.proposalId}/${entry.date}-${entry.mealTime}`;
  return (
    <li className={styles.right}>
      <MealImage src={entry.image} width={72} />
      <div className={styles.text}>
        <span className={styles.status}>{m.orders.status[entry.status]}</span>
        <Link href={href}>{entry.name}</Link>
        <div className="muted">
          <p>{m.meal.title(entry.date, entry.mealTime)}</p>
          {right && <p>{m.orders.from(right.item.providerName, right.item.method)}</p>}
          {right && <p>{m.orders.window(right.item.pickupStart, right.item.pickupEnd)}</p>}
          {right?.item.needsCooking && <p>{m.item.effort(right.item)}</p>}
          {deadline && <p>{deadline > now ? m.orders.until(m.dateTime(deadline)) : m.orders.closed}</p>}
        </div>
      </div>
    </li>
  );
}

/** A calendar by month. Choosing a day shows its meals and their state below */
export function CalendarView({ month, day, today, now, rights, plans, m }: {
  month: Month; day: string | null; today: DateString; now: Date; rights: Right[]; plans: Plan[]; m: Messages;
}) {
  const days = monthDays(month);
  const entries = calendarEntries(rights, plans, today);
  // If none is chosen, today or the first day of the month with something planned
  const selected = days.find((date) => date !== null && date === day)
    ?? (monthOf(today) === month ? today : days.find((date) => date !== null && entries.has(date)) ?? `${month}-01`);
  const chosen = entries.get(selected) ?? [];
  const [year, number] = month.split("-").map(Number) as [number, number];
  const move = (count: number, icon: "back" | "next", label: string) => {
    const to = addMonths(month, count);
    return parseMonth(to, today) === to
      ? <Link href={`/orders?view=calendar&month=${to}`} aria-label={label}><Icon name={icon} /></Link> : <span />;
  };
  return (
    <>
      <div className={styles.month}>
        {move(-1, "back", m.orders.previous)}
        <h2>{m.orders.month(year, number)}</h2>
        {move(1, "next", m.orders.next)}
      </div>
      <div className={styles.calendar}>
        {m.weekdayButtons.map((name, i) => <span key={i} className="muted" aria-hidden="true">{name}</span>)}
        {days.map((date, i) => {
          if (!date) return <span key={i} />;
          const [first] = entries.get(date) ?? [];
          const label = `${m.date(date)} ${first ? `${first.name} ${m.orders.status[first.status]}` : m.orders.none}`;
          return (
            <Link key={date} href={`/orders?view=calendar&month=${month}&day=${date}`} scroll={false} aria-label={label}
              aria-current={date === selected ? "date" : undefined} data-today={date === today || undefined}
              data-past={date < today || undefined} data-status={first?.status}>
              <span>{monthAndDay(date)[1]}</span>
              {first && <><MealImage src={first.image} width={36} /><small>{m.orders.shortStatus[first.status]}</small></>}
            </Link>
          );
        })}
      </div>
      <section className="card" aria-live="polite">
        <h2 className={styles.cardTitle}>{m.date(selected)}</h2>
        {chosen.length === 0 ? <p className={styles.total}>{m.orders.nothing}</p> : (
          <ul className={styles.rows}>{chosen.map((entry) => <Entry key={entry.key} entry={entry} now={now} m={m} />)}</ul>
        )}
      </section>
    </>
  );
}
