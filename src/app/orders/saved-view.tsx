import Link from "next/link";
import { save } from "@/app/chat/actions";
import { saveItem } from "@/app/items/actions";
import { UnsaveButton } from "@/components/cards/action-button";
import { MealImage } from "@/components/cards/meal-row";
import type { Messages } from "@/lib/i18n/messages";
import { closedMeals, IDEA_SORTS, type IdeaSort, isClosed, sortIdeas, sortPlans } from "@/lib/order-views";
import { mealMinutes } from "@/lib/planner";
import type { SavedItem } from "@/lib/saved";
import type { Plan } from "@/lib/types";
import styles from "./orders.module.css";

function ReadyPlan({ plan, excludedAllergens, now, m }: {
  plan: Plan; excludedAllergens: string[]; now: Date; m: Messages;
}) {
  const { meals, weekStart } = plan;
  const title = m.orders.planTitle(meals[0]?.date ?? weekStart, meals.at(-1)?.date ?? weekStart, meals.length);
  const closed = closedMeals(plan, excludedAllergens, now);
  const open = meals.length + plan.gone > closed;
  // Meals the shop stopped offering are hidden, so there may be none to edit
  const broken = meals.find((meal) => isClosed(meal, excludedAllergens, now));
  const chat = `/chat#${plan.groupId}`;
  const deadline = new Date(Math.min(...meals.flatMap((meal) => meal.dishes).map((d) => d.orderDeadline.getTime())));
  const minutes = meals.reduce((sum, meal) => sum + mealMinutes(meal), 0);
  return (
    <div className={`card ${styles.saved}`}>
      <div className={styles.between}><h3>{title}</h3><b>{m.yen(plan.total)}</b></div>
      <div className={styles.pictures}>
        {meals.map((meal) => <MealImage key={`${meal.date} ${meal.mealTime}`} src={meal.dishes[0]!.image} width={56} />)}
      </div>
      {closed === 0 ? <p className="muted">{m.orders.planNote(m.orders.work(minutes), m.dateTime(deadline))}</p>
        : <p className={styles.closed}>{open ? m.orders.closedMeals(closed) : m.orders.closedPlan}</p>}
      {closed === 0 ? <Link className="button" href={`/checkout/${plan.proposalId}`}>{m.orders.review}</Link>
        : open && (
          <Link className="button" href={broken ? `/chat/${plan.proposalId}/${broken.date}-${broken.mealTime}` : chat}>
            {m.orders.fixPlan}
          </Link>
        )}
      <div className={styles.actions}>
        <Link className="chip" href={chat}>{m.orders.seePlan}</Link>
        <UnsaveButton id={plan.proposalId} name={title} action={save} />
      </div>
    </div>
  );
}

/** What is not ordered yet: plans that are ready to order, and items to use in a plan some day */
export function SavedView({ plans, items, sort, excludedAllergens, now, m }: {
  plans: Plan[]; items: SavedItem[]; sort: IdeaSort; excludedAllergens: string[]; now: Date; m: Messages;
}) {
  return (
    <>
      <p className="muted">{m.orders.savedNote}</p>
      <section className={styles.group}>
        <h2>{m.orders.plans}</h2>
        {plans.length === 0 && <p>{m.orders.noPlans}</p>}
        {sortPlans(plans, excludedAllergens, now).map((plan) => (
          <ReadyPlan key={plan.groupId} plan={plan} excludedAllergens={excludedAllergens} now={now} m={m} />
        ))}
      </section>
      <section className={styles.group}>
        <h2>{m.orders.items}</h2>
        {items.length === 0 && <p>{m.orders.noItems}</p>}
        {items.length > 1 && (
          <nav className={styles.actions} aria-label={m.orders.sortIdeas}>
            {IDEA_SORTS.map((by) => (
              <Link key={by} className="chip" href={`/orders?view=saved&sort=${by}`} scroll={false}
                aria-current={by === sort ? "true" : undefined}>
                {m.orders.ideaSorts[by]}
              </Link>
            ))}
          </nav>
        )}
        <ul className={styles.ideas}>
          {sortIdeas(items, sort).map(({ menuId, name, image, price, offer }) => (
            <li key={menuId} className={`card ${styles.idea}`} data-closed={offer ? undefined : ""}>
              <MealImage src={image} width={220} />
              <div className={styles.text}>
                {offer ? <Link href={`/items/${offer.id}`}>{name}</Link> : <b>{name}</b>}
                <p><b>{m.yen(price)}</b></p>
                {offer ? <p className="muted">{m.item.work(offer)}<br />{m.orders.orderBy(m.dateTime(offer.orderDeadline))}</p>
                  : <p className="muted">{m.orders.closedItem}</p>}
              </div>
              <div className={styles.ideaActions}>
                {offer && <Link className="chip" href={`/items/${offer.id}/add`}>{m.orders.addToPlan}</Link>}
                <UnsaveButton id={menuId} name={name} action={saveItem} />
              </div>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
