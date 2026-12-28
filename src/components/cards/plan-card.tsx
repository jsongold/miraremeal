import { Tape } from "@/components/tape";
import { addDays, jstDate, mondayOf, weekdayOf } from "@/lib/dates";
import type { Messages } from "@/lib/i18n/messages";
import { getMessages } from "@/lib/i18n/server";
import type { Offer, Plan } from "@/lib/types";
import styles from "./cards.module.css";
import { DismissButton, type DismissAction } from "./dismiss-button";
import { MealImage, MealName } from "./meal-row";

function planTitle(plan: Plan, now: Date, m: Messages): string {
  if (plan.source === "panel") return m.cards.newPlan;
  const nextWeek = addDays(mondayOf(jstDate(now)), 7);
  return plan.weekStart === nextWeek ? m.cards.nextWeek : m.cards.suggestionFrom(plan.weekStart);
}

function averageText(offers: Offer[], m: Messages): string {
  const average = (key: "kcal" | "protein" | "salt") =>
    offers.reduce((sum, offer) => sum + offer[key], 0) / offers.length;
  return m.cards.average(
    Math.round(average("kcal")), Math.round(average("protein")), average("salt").toFixed(1),
  );
}

function deadlineText(offers: Offer[], now: Date, m: Messages): string {
  const first = new Date(Math.min(...offers.map((offer) => offer.orderDeadline.getTime())));
  return first > now ? m.cards.orderUntil(m.dateTime(first)) : m.cards.orderClosed;
}

/** 1週間の献立の提案。dismiss を渡すと、おすすめに「今週は見送る」を出す */
export async function PlanCard({ plan, now, dismiss }: { plan: Plan; now: Date; dismiss?: DismissAction }) {
  const m = await getMessages();
  const title = planTitle(plan, now, m);
  const offers = plan.lines.map((line) => line.offer);
  const summary = m.cards.planSummary(plan.lines.length, plan.total);
  const suggestion = plan.source === "suggestion";
  const first = offers[0];

  return (
    <section className="card" aria-label={title}>
      <div className={styles.title}>
        <h2>{title}</h2>
        <span className="muted">{summary}</span>
      </div>
      {!suggestion && <p className={`muted ${styles.conditions}`}>{m.cards.conditions(plan.conditions)}</p>}
      {suggestion && first && (
        <div className={styles.hero}>
          <MealImage src={first.image} width={224} />
          <div className={styles.tape}><Tape>{m.cards.startsOn(first.pickupDate)}</Tape></div>
        </div>
      )}
      <ul className={styles.rows}>
        {plan.lines.map(({ offer, price, reason }) => (
          <li key={offer.id} className={styles.planRow}>
            <div className={styles.day}>
              <b>{m.weekdays[weekdayOf(offer.pickupDate)]}</b>
              <span>{m.dayAndMeal(offer.pickupDate, offer.mealTime)}</span>
            </div>
            <MealImage src={offer.image} width={72} />
            <div>
              <MealName offer={offer} />
              {reason && <div className={styles.details}>{m.cards.reason(reason, plan.conditions)}</div>}
            </div>
            <b>{m.yen(price)}</b>
          </li>
        ))}
      </ul>
      {first && (
        <div className={styles.footer}>
          <p className="muted">{averageText(offers, m)}</p>
          {plan.status === "proposed" && (
            <>
              <p className="muted">{deadlineText(offers, now, m)}</p>
              <button type="button" className={`button ${styles.confirm}`} disabled>
                <span>{m.cards.confirm}</span>
                <span>{summary}</span>
              </button>
              <p className="muted">{m.cards.confirmLater}</p>
              {suggestion && dismiss && <DismissButton proposalId={plan.proposalId} action={dismiss} />}
            </>
          )}
          {plan.status === "dismissed" && <p>{m.cards.dismissed}</p>}
          {plan.status === "superseded" && <p>{m.cards.superseded}</p>}
        </div>
      )}
    </section>
  );
}
