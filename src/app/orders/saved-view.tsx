import Link from "next/link";
import { save } from "@/app/chat/actions";
import { saveItem } from "@/app/items/actions";
import { UnsaveButton } from "@/components/cards/action-button";
import { MealImage } from "@/components/cards/meal-row";
import type { Messages } from "@/lib/i18n/messages";
import { closedMeals } from "@/lib/order-views";
import { mealMinutes } from "@/lib/planner";
import type { SavedItem } from "@/lib/saved";
import type { Plan } from "@/lib/types";
import styles from "./orders.module.css";

function SavedPlan({ plan, closed, m }: { plan: Plan; closed: number; m: Messages }) {
  const { meals, weekStart } = plan;
  const title = m.orders.planTitle(meals[0]?.date ?? weekStart, meals.at(-1)?.date ?? weekStart, meals.length);
  const open = meals.length + plan.gone > closed;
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
      <div className={styles.actions}>
        <UnsaveButton id={plan.proposalId} name={title} action={save} />
        <Link className="chip" href={`/chat#${plan.groupId}`}>{m.orders.seePlan}</Link>
        <button type="button" className="chip" disabled>{m.cards.confirm}</button>
      </div>
    </div>
  );
}

/** まだ注文していない、保存した献立と商品 */
export function SavedView({ plans, items, excludedAllergens, now, m }: {
  plans: Plan[]; items: SavedItem[]; excludedAllergens: string[]; now: Date; m: Messages;
}) {
  return (
    <>
      <p className="muted">{m.orders.savedNote}</p>
      <section className={styles.group}>
        <h2>{m.orders.plans}</h2>
        {plans.length === 0 && <p>{m.orders.noPlans}</p>}
        {plans.map((plan) => (
          <SavedPlan key={plan.groupId} plan={plan} closed={closedMeals(plan, excludedAllergens, now)} m={m} />
        ))}
        {plans.length > 0 && <p className="muted">{m.cards.confirmLater}</p>}
      </section>
      <section className={styles.group}>
        <h2>{m.orders.items}</h2>
        {items.length === 0 ? <p>{m.orders.noItems}</p> : (
          <ul className={`card ${styles.rows}`}>
            {items.map(({ menuId, name, image, price, offer }) => (
              <li key={menuId} className={styles.item}>
                <MealImage src={image} width={72} />
                <div className={styles.text}>
                  {offer ? <Link href={`/items/${offer.id}`}>{name}</Link> : <b>{name}</b>}
                  {offer ? <p className="muted">{m.item.work(offer)}</p> : <p className={styles.closed}>{m.orders.closedItem}</p>}
                  <b>{m.yen(price)}</b>
                </div>
                <div className={styles.itemActions}>
                  {offer && <Link className="chip" href={`/items/${offer.id}/add`}>{m.orders.addToPlan}</Link>}
                  <UnsaveButton id={menuId} name={name} action={saveItem} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
