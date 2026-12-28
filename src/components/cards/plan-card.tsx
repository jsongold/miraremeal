import Link from "next/link";
import { Tape } from "@/components/tape";
import { addDays, jstDate, mondayOf, weekdayOf } from "@/lib/dates";
import type { Messages } from "@/lib/i18n/messages";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { lacksStaple, mealMinutes, mealNutrition, sameSlot } from "@/lib/planner";
import { getEffortNames } from "@/lib/preferences";
import type { Meal, Plan, PlanMeal } from "@/lib/types";
import { type CardActions, DismissButton, ReviewButton, SaveButton, TuneButtons } from "./action-button";
import styles from "./cards.module.css";
import { MealImage } from "./meal-row";

function planTitle(plan: Plan, now: Date, m: Messages): string {
  if (plan.source === "panel") return m.cards.newPlan;
  const nextWeek = addDays(mondayOf(jstDate(now)), 7);
  return plan.weekStart === nextWeek ? m.cards.nextWeek : m.cards.suggestionFrom(plan.weekStart);
}

function averageText(meals: Meal[], m: Messages): string {
  const nutrition = meals.map(mealNutrition);
  const average = (key: "kcal" | "protein" | "salt") =>
    nutrition.reduce((sum, n) => sum + n[key], 0) / meals.length;
  return m.cards.average(
    Math.round(average("kcal")), Math.round(average("protein")), average("salt").toFixed(1),
  );
}

function deadlineText(meals: Meal[], now: Date, m: Messages): string {
  const first = new Date(Math.min(...meals.flatMap((meal) => meal.dishes).map((d) => d.orderDeadline.getTime())));
  return first > now ? m.cards.orderUntil(m.dateTime(first)) : m.cards.orderClosed;
}

/** When and how to receive. The same delivery from one shop takes one line */
function receivingTexts(meals: Meal[], m: Messages): string[] {
  const dishes = meals.flatMap((meal) => meal.dishes);
  const deliveries = dishes.filter((d) => d.method === "delivery")
    .map((d) => m.cards.delivery(m.dateTime(d.pickupStart), d.providerName, d.shippingFee));
  return [...new Set(deliveries), ...(dishes.some((d) => d.method === "pickup") ? [m.cards.pickupOnDay] : [])];
}

function MealRow({ meal, plan, changed, editable, m }: {
  meal: PlanMeal; plan: Plan; changed: boolean; editable: boolean; m: Messages;
}) {
  const [main, ...rest] = meal.dishes;
  const name = main!.name;
  return (
    <li className={styles.planRow} data-changed={changed || undefined}>
      <span className={styles.day}>
        <b>{m.weekdays[weekdayOf(meal.date)]}</b>
        <span>{m.dayAndMeal(meal.date, meal.mealTime)}</span>
      </span>
      <MealImage src={main!.image} width={72} />
      <span className={styles.name}>
        <Link className={styles.nameLink} href={`/items/${main!.id}`} scroll={false}>{name}</Link>
        <span className={styles.line}>
          {main!.level === 4 ? m.cards.fresh : m.cards.work(mealMinutes(meal), meal.dishes.some((d) => d.needsCooking))}
        </span>
        <span className={styles.line}>
          {rest.length === 0 ? main!.providerName : rest.map((dish) => (
            <Link key={dish.id} className={styles.extra} href={`/items/${dish.id}`} scroll={false}>＋{dish.name}</Link>
          ))}
        </span>
        {lacksStaple(meal) && <span className={styles.line}>{m.cards.noStaple}</span>}
        {meal.reason && <span className={styles.line}>{m.cards.reason(meal.reason, plan.conditions)}</span>}
      </span>
      <span className={styles.itemActions}>
        <b>{m.yen(meal.price)}</b>
        {editable && (
          <Link className="chip" href={`/chat/${plan.proposalId}/${meal.date}-${meal.mealTime}`}
            aria-label={m.cards.editMeal(meal.date, meal.mealTime, name)}>
            {m.cards.edit}
          </Link>
        )}
      </span>
    </li>
  );
}

/**
 * A proposed week of meals. Pass actions to allow adjusting, saving and skipping. Also works outside the chat.
 * A plan that is not stored yet has review instead, which stores it and opens the review.
 */
export async function PlanCard({ plan, now, actions, review }: {
  plan: Plan; now: Date; actions?: CardActions; review?: () => Promise<string | null>;
}) {
  const m = await getMessages();
  const efforts = await getEffortNames(await getLocale());
  const title = planTitle(plan, now, m);
  const { meals, notice, proposalId } = plan;
  const summary = m.cards.planSummary(meals.length, plan.total);
  const suggestion = plan.source === "suggestion";
  const first = meals[0];
  const open = plan.status === "proposed";
  const change = notice && "found" in notice && notice.found ? notice : null;
  const changed = change && meals.find((meal) => sameSlot(meal, change));
  const minutes = meals.reduce((sum, meal) => sum + mealMinutes(meal), 0);
  const cooking = [...new Map(
    meals.flatMap((meal) => meal.dishes).filter((d) => d.needsCooking).map((d) => [d.menuId, d]),
  ).values()];

  return (
    <section className="card" id={plan.groupId} aria-label={title}>
      <div className={styles.title}>
        <h2>{title}</h2>
        <span className="muted">{summary}</span>
      </div>
      {!suggestion && <p className={`muted ${styles.conditions}`}>{m.cards.conditions(plan.conditions, efforts)}</p>}
      {suggestion && first && (
        <div className={styles.hero}>
          <MealImage src={first.dishes[0]!.image} width={224} />
          <div className={styles.tape}><Tape>{m.cards.startsOn(first.date)}</Tape></div>
        </div>
      )}
      <ul className={styles.rows}>
        {meals.map((meal) => (
          <MealRow key={`${meal.date} ${meal.mealTime}`} meal={meal} plan={plan} changed={open && meal === changed}
            editable={open && !review} m={m} />
        ))}
      </ul>
      {first && (
        <div className={styles.footer}>
          {open && <p className="muted">{m.cards.editHint}</p>}
          <dl className={styles.facts}>
            <div><dt>{m.cards.minutesTotal}</dt><dd>{m.cards.minutesOfWeek(minutes)}</dd></div>
            <div><dt>{m.cards.shipping}</dt><dd>{plan.shipping === 0 ? m.cards.noShipping : m.yen(plan.shipping)}</dd></div>
          </dl>
          {open && actions && (
            <TuneButtons proposalId={proposalId} action={actions.tune}
              notice={notice && m.cards.notice(notice, changed?.dishes[0]?.name ?? "")} />
          )}
          {cooking.length > 0 && (
            <details className={styles.steps}>
              <summary>{m.cards.cookingSteps}</summary>
              {cooking.map((dish) => (
                <div key={dish.menuId}>
                  <b>{dish.name}</b>
                  <ol>{dish.cookingSteps.map((step) => <li key={step}>{step}</li>)}</ol>
                </div>
              ))}
              <p>{m.cards.cookThrough}</p>
            </details>
          )}
          <div className="muted">
            {receivingTexts(meals, m).map((text) => <p key={text}>{text}</p>)}
            <p>{averageText(meals, m)}</p>
            {open && <p>{deadlineText(meals, now, m)}</p>}
          </div>
          {review && <ReviewButton action={review}><span>{m.cards.confirm}</span><span>{summary}</span></ReviewButton>}
          {open && !review && (
            <>
              <div className={actions ? styles.buttons : undefined}>
                {actions && <SaveButton id={proposalId} saved={plan.saved} action={actions.save} />}
                <Link className={`button ${styles.confirm}`} href={`/checkout/${proposalId}`}>
                  <span>{m.cards.confirm}</span>
                  <span>{summary}</span>
                </Link>
              </div>
              {suggestion && actions && <DismissButton proposalId={proposalId} action={actions.dismiss} />}
            </>
          )}
          {plan.status === "dismissed" && <p>{m.cards.dismissed}</p>}
          {plan.status === "superseded" && <p>{m.cards.superseded}</p>}
        </div>
      )}
    </section>
  );
}
