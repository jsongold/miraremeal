import Link from "next/link";
import { Icon } from "@/components/icon";
import type { Messages } from "@/lib/i18n/messages";
import { getMessages } from "@/lib/i18n/server";
import { lacksStaple, mealMinutes, sameSlot } from "@/lib/planner";
import type { Meal, Plan, PlanMeal } from "@/lib/types";
import { type SaveAction, SaveButton } from "./action-button";
import styles from "./cards.module.css";
import { MealImage } from "./meal-row";

export function deadlineText(meals: Meal[], now: Date, m: Messages): string {
  const first = new Date(Math.min(...meals.flatMap((meal) => meal.dishes).map((d) => d.orderDeadline.getTime())));
  return first > now ? m.cards.orderUntil(m.dateTime(first)) : m.cards.orderClosed;
}

function MealRow({ meal, changed, edit, m }: { meal: PlanMeal; changed: boolean; edit: string | null; m: Messages }) {
  const [main, ...rest] = meal.dishes;
  const minutes = mealMinutes(meal);
  return (
    <li className={styles.planRow} data-changed={changed || undefined}>
      <MealImage src={main!.image} width={72} />
      <span className={styles.name}>
        <Link className={styles.nameLink} href={`/items/${main!.id}`} scroll={false}>{main!.name}</Link>
        <span className={styles.price}>
          <b>{m.yen(meal.price)}</b>
          {minutes > 0 && <span>{m.cards.work(minutes, meal.dishes.some((d) => d.needsCooking))}</span>}
        </span>
        {lacksStaple(meal) && <span className={styles.line}>{m.cards.noStaple}</span>}
      </span>
      {edit && <Link className={styles.icon} href={edit} aria-label={m.cards.editMeal(main!.name)}><Icon name="change" /></Link>}
      {rest.length > 0 && (
        <span className={styles.extras}>
          {rest.map((dish) => (
            <Link key={dish.id} className={styles.extra} href={`/items/${dish.id}`} scroll={false}>＋{dish.name}</Link>
          ))}
        </span>
      )}
    </li>
  );
}

/** The items of a plan that is not the current suggestion. The days are left to the order review */
export async function PlanCard({ plan, now, save }: { plan: Plan; now: Date; save: SaveAction }) {
  const m = await getMessages();
  const { meals, proposalId } = plan;
  const open = plan.status === "proposed";
  // Moves are made and reported in the order review
  const notice = plan.notice?.action === "edit" && plan.notice.movedFrom ? null : plan.notice;
  const change = notice && "found" in notice && notice.found ? notice : null;
  const changed = change && meals.find((meal) => sameSlot(meal, change));

  return (
    <section className="card" id={plan.groupId} aria-label={m.cards.suggested}>
      <div className={styles.title}>
        <h2>{m.cards.suggested}</h2>
        <b>{m.cards.planSummary(meals.length, plan.total)}</b>
      </div>
      <ul className={styles.rows}>
        {meals.map((meal) => (
          <MealRow key={`${meal.date} ${meal.mealTime}`} meal={meal} changed={open && meal === changed} m={m}
            edit={open ? `/chat/${proposalId}/${meal.date}-${meal.mealTime}` : null} />
        ))}
      </ul>
      {meals.length > 0 && (
        <div className={styles.footer}>
          <div role="status">
            {notice && <p className={styles.notice}>{m.cards.notice(notice, changed?.dishes[0]?.name ?? "")}</p>}
          </div>
          <p className="muted">{[m.cards.withShipping(plan.shipping), ...(open ? [deadlineText(meals, now, m)] : [])].join(m.sentenceGap)}</p>
          {open && (
            <div className={styles.buttons}>
              <SaveButton id={proposalId} saved={plan.saved} action={save} />
              <Link className="button" href={`/checkout/${proposalId}`}>{m.cards.confirm}</Link>
            </div>
          )}
          {plan.status === "dismissed" && <p>{m.cards.dismissed}</p>}
          {plan.status === "superseded" && <p>{m.cards.superseded}</p>}
        </div>
      )}
    </section>
  );
}
