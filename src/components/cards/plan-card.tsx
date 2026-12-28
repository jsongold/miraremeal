import Link from "next/link";
import { Icon } from "@/components/icon";
import { Tape } from "@/components/tape";
import { addDays, jstDate, mondayOf, weekdayOf } from "@/lib/dates";
import type { Messages } from "@/lib/i18n/messages";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { lacksStaple, mealMinutes, mealNutrition, sameSlot } from "@/lib/planner";
import { getEffortNames } from "@/lib/preferences";
import { slotsOf } from "@/lib/proposals";
import type { Meal, MealSlot, Plan, PlanMeal } from "@/lib/types";
import { type CardActions, DismissButton, ReviewButton, SaveButton, TuneButtons } from "./action-button";
import styles from "./cards.module.css";
import { MealImage } from "./meal-row";
import { type MoveAction, PlanRows } from "./plan-rows";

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

const Day = ({ slot, m }: { slot: MealSlot; m: Messages }) => (
  <span className={styles.day}>
    <b>{m.weekdays[weekdayOf(slot.date)]}</b>
    <span>{m.dayAndMeal(slot.date, slot.mealTime)}</span>
  </span>
);

/** Everything in a row but the day. movable makes the picture a grip, and the details offer the days */
function MealCells({ meal, plan, movable, editable, m }: {
  meal: PlanMeal; plan: Plan; movable: boolean; editable: boolean; m: Messages;
}) {
  const [main, ...rest] = meal.dishes;
  const name = main!.name;
  const href = `/items/${main!.id}${movable ? `?meal=${meal.date}-${meal.mealTime}&plan=${plan.proposalId}` : ""}`;
  const picture = <MealImage src={main!.image} width={72} />;
  return (
    <>
      {/* The name is the same link, so this one is only for the pointer */}
      {movable ? (
        <Link className={styles.grip} href={href} scroll={false} prefetch={false} draggable={false} tabIndex={-1} aria-hidden data-grip>
          {picture}<span><Icon name="grip" size={16} /></span>
        </Link>
      ) : picture}
      <span className={styles.name}>
        <Link className={styles.nameLink} href={href} scroll={false}>{name}</Link>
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
    </>
  );
}

/**
 * A proposed week of meals. Pass actions to allow adjusting, saving and skipping. Also works outside the chat.
 * A plan that is not stored yet has review instead, which stores it and opens the review.
 */
export async function PlanCard({ plan, now, actions, review, move }: {
  plan: Plan; now: Date; actions?: CardActions; review?: () => Promise<string | null>;
  /** Lets the user move meals to other days */
  move?: MoveAction;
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
  const moved = notice?.action === "edit" && notice.movedFrom ? m.cards.moved(notice, notice.movedFrom) : null;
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
      {open && move ? (
        <PlanRows proposalId={proposalId} status={moved ?? m.cards.moveHint} move={move}
          rows={slotsOf(plan).map((slot) => {
            const meal = meals.find((other) => sameSlot(other, slot));
            return {
              slot, day: <Day slot={slot} m={m} />, changed: meal !== undefined && meal === changed,
              meal: meal ? <MealCells meal={meal} plan={plan} movable editable={!review} m={m} /> : null,
            };
          })} />
      ) : (
        <ul className={styles.rows}>
          {meals.map((meal) => (
            <li key={`${meal.date} ${meal.mealTime}`} className={styles.planRow}>
              <Day slot={meal} m={m} />
              <MealCells meal={meal} plan={plan} movable={false} editable={false} m={m} />
            </li>
          ))}
        </ul>
      )}
      {first && (
        <div className={styles.footer}>
          {open && <p className="muted">{m.cards.editHint}</p>}
          <dl className={styles.facts}>
            <div><dt>{m.cards.minutesTotal}</dt><dd>{m.cards.minutesOfWeek(minutes)}</dd></div>
            <div><dt>{m.cards.shipping}</dt><dd>{plan.shipping === 0 ? m.cards.noShipping : m.yen(plan.shipping)}</dd></div>
          </dl>
          {open && actions && (
            <TuneButtons proposalId={proposalId} action={actions.tune}
              notice={moved ? null : notice && m.cards.notice(notice, changed?.dishes[0]?.name ?? "")} />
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
