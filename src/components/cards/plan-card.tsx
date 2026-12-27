import { Tape } from "@/components/tape";
import {
  addDays, dateTime, dateWithDay, jstDate, MEAL_TIME_NAMES, mondayOf, shortDate, WEEKDAYS, weekdayOf,
} from "@/lib/dates";
import { yen } from "@/lib/labels";
import type { Offer, Plan } from "@/lib/types";
import styles from "./cards.module.css";
import { DismissButton, type DismissAction } from "./dismiss-button";
import { conditionsText } from "./format";
import { MealImage, MealName } from "./meal-row";

function planTitle(plan: Plan, now: Date): string {
  if (plan.source === "panel") return "新しい献立";
  const nextWeek = addDays(mondayOf(jstDate(now)), 7);
  return plan.weekStart === nextWeek ? "来週のおすすめ" : `${dateWithDay(plan.weekStart)}からのおすすめ`;
}

function averageText(offers: Offer[]): string {
  const average = (key: "kcal" | "protein" | "salt") =>
    offers.reduce((sum, offer) => sum + offer[key], 0) / offers.length;
  return `1食の平均${Math.round(average("kcal"))}kcal、たんぱく質${Math.round(average("protein"))}g、食塩相当${average("salt").toFixed(1)}g`;
}

function deadlineText(offers: Offer[], now: Date): string {
  const first = new Date(Math.min(...offers.map((offer) => offer.orderDeadline.getTime())));
  return first > now ? `${dateTime(first)}まで予約できます。` : "予約の受付は終わりました。";
}

/** 1週間の献立の提案。dismiss を渡すと、おすすめに「今週は見送る」を出す */
export function PlanCard({ plan, now, dismiss }: { plan: Plan; now: Date; dismiss?: DismissAction }) {
  const title = planTitle(plan, now);
  const offers = plan.lines.map((line) => line.offer);
  const summary = `${plan.lines.length}食 ${yen(plan.total)}`;
  const suggestion = plan.source === "suggestion";
  const first = offers[0];

  return (
    <section className="card" aria-label={title}>
      <div className={styles.title}>
        <h2>{title}</h2>
        <span className="muted">{summary}</span>
      </div>
      {!suggestion && <p className={`muted ${styles.conditions}`}>{conditionsText(plan.conditions)}</p>}
      {suggestion && first && (
        <div className={styles.hero}>
          <MealImage src={first.image} width={224} />
          <div className={styles.tape}><Tape>{dateWithDay(first.pickupDate)}から</Tape></div>
        </div>
      )}
      <ul className={styles.rows}>
        {plan.lines.map(({ offer, price, reason }) => (
          <li key={offer.id} className={styles.planRow}>
            <div className={styles.day}>
              <b>{WEEKDAYS[weekdayOf(offer.pickupDate)]}</b>
              <span>{shortDate(offer.pickupDate)} {MEAL_TIME_NAMES[offer.mealTime]}</span>
            </div>
            <MealImage src={offer.image} width={72} />
            <div>
              <MealName offer={offer} />
              {reason && <div className={styles.details}>{reason}</div>}
            </div>
            <b>{yen(price)}</b>
          </li>
        ))}
      </ul>
      {first && (
        <div className={styles.footer}>
          <p className="muted">{averageText(offers)}</p>
          {plan.status === "proposed" && (
            <>
              <p className="muted">{deadlineText(offers, now)}</p>
              <button type="button" className={`button ${styles.confirm}`} disabled>
                <span>確認へ進む</span>
                <span>{summary}</span>
              </button>
              <p className="muted">購入の確認は、次に作ります。</p>
              {suggestion && dismiss && <DismissButton proposalId={plan.proposalId} action={dismiss} />}
            </>
          )}
          {plan.status === "dismissed" && <p>見送りました</p>}
          {plan.status === "superseded" && <p>新しい提案に変わりました</p>}
        </div>
      )}
    </section>
  );
}
