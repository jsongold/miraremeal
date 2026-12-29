import Link from "next/link";
import { allergensPath } from "@/app/me/allergens/path";
import { MealImage } from "@/components/cards/meal-row";
import type { Messages } from "@/lib/i18n/messages";
import { allSlots, type OrderDraft } from "@/lib/order-draft";
import { sameSlot } from "@/lib/planner";
import type { Offer, Plan } from "@/lib/types";
import { dropPlan, usePlan } from "./actions";
import { type BoardDish, DayBoard } from "./day-board";
import styles from "./orders.module.css";
import { PlanButton } from "./plan-button";

const isExtra = (offer: Offer | null) => offer?.role === "side" || offer?.role === "staple";
const toDish = (offer: Offer): BoardDish => ({
  menuId: offer.menuId, offerId: offer.id, name: offer.name, image: offer.image, price: offer.price, extra: isExtra(offer),
});

/** Plans saved before Orders was the place to choose days. Their meals go into the order with one tap */
function SavedPlans({ plans, m }: { plans: Plan[]; m: Messages }) {
  return (
    <section className={styles.group}>
      <h2>{m.orders.plans}</h2>
      {plans.map(({ groupId, proposalId, weekStart, meals, total }) => {
        const title = m.orders.planTitle(meals[0]?.date ?? weekStart, meals.at(-1)?.date ?? weekStart, meals.length);
        return (
          <div key={groupId} className={`card ${styles.saved}`}>
            <div className={styles.between}><h3>{title}</h3><b>{m.yen(total)}</b></div>
            <div className={styles.pictures}>
              {meals.map((meal) => <MealImage key={`${meal.date} ${meal.mealTime}`} src={meal.dishes[0]!.image} width={56} />)}
            </div>
            <div className={styles.actions}>
              {meals.length > 0 && <PlanButton id={proposalId} action={usePlan} label={m.orders.usePlan} />}
              <PlanButton id={proposalId} action={dropPlan} label={m.orders.remove} name={m.orders.removeNamed(title)} />
            </div>
          </div>
        );
      })}
    </section>
  );
}

/** Where picked dishes get their day */
export function DecideView({ draft, plans, m }: { draft: OrderDraft | null; plans: Plan[]; m: Messages }) {
  const picked = draft !== null && (draft.meals.length > 0 || draft.undecided.length > 0);
  return (
    <>
      {picked ? (
        <DayBoard all={allSlots(draft.weekStart)} weekStart={draft.weekStart} weeks={draft.weeks}
          waiting={draft.undecided.map(({ menuId, name, image, price, offer }) =>
            ({ menuId, offerId: offer?.id ?? null, name, image, price, extra: isExtra(offer) }))}
          days={draft.slots.map((slot) =>
            ({ slot, dishes: draft.meals.find((meal) => sameSlot(meal, slot))?.dishes.map(toDish) ?? [] }))} />
      ) : (
        <div className={styles.group}>
          <p>{m.orders.nothingPicked}</p>
          <Link className="button" href="/search">{m.orders.toSearch}</Link>
          <Link className={styles.link} href="/chat">{m.orders.toPlan}</Link>
        </div>
      )}
      {plans.length > 0 && <SavedPlans plans={plans} m={m} />}
    </>
  );
}

/** Total and the way to the order review. Dishes without a day are counted, never ordered silently */
export function DecideFooter({ draft, allergens, m }: {
  draft: OrderDraft; /** Names of what is left out. null if never answered */ allergens: string[] | null; m: Messages;
}) {
  const { proposalId, meals, undecided, subtotal, shipping } = draft;
  const count = meals.reduce((sum, meal) => sum + meal.dishes.length, 0);
  return (
    <footer className={styles.footer}>
      <p className={styles.between}>
        <span className="muted">{m.orders.placed(count, subtotal)}<br />{m.orders.shipping(shipping)}</span>
        <b className={styles.sum}>{m.orders.total(subtotal + shipping)}</b>
      </p>
      <p className="muted">
        <Link className={styles.allergens} href={allergensPath()} scroll={false}>{m.orders.allergens(allergens)}</Link>
        {undecided.length > 0 && <b>{m.orders.notIncluded(undecided.length)}</b>}
      </p>
      {proposalId ? <Link className="button" href={allergens === null ? allergensPath(`/checkout/${proposalId}`) : `/checkout/${proposalId}`}>{m.cards.confirm}</Link>
        : <button type="button" className="button" disabled>{m.cards.confirm}</button>}
    </footer>
  );
}
