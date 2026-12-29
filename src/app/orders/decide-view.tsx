import Link from "next/link";
import { allergensPath } from "@/app/me/allergens/path";
import { MealImage } from "@/components/cards/meal-row";
import type { Messages } from "@/lib/i18n/messages";
import { allSlots, type OrderDraft } from "@/lib/order-draft";
import { sameSlot } from "@/lib/planner";
import type { Offer, Plan } from "@/lib/types";
import { dropPlan, usePlan } from "./actions";
import styles from "./orders.module.css";
import { PlanButton } from "./plan-button";
import { WeekEditor } from "./week-editor";

const isExtra = (role: Offer["role"]) => role === "side" || role === "staple";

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

/** Where the week is put together from the liked dishes. top is the heading of the screen */
export function DecideView({ draft, plans, top, m }: { draft: OrderDraft | null; plans: Plan[]; top: React.ReactNode; m: Messages }) {
  const saved = plans.length > 0 && <SavedPlans plans={plans} m={m} />;
  if (!isStarted(draft)) {
    return (
      <main className={styles.page}>
        {top}
        <div className={styles.group}>
          <p>{m.orders.noLikes}</p>
          <Link className="button" href="/search">{m.orders.toSearch}</Link>
          <Link className={styles.link} href="/chat">{m.orders.toPlan}</Link>
        </div>
        {saved}
      </main>
    );
  }
  const { weekStart, weeks, meals, liked, gone } = draft;
  const all = allSlots(weekStart);
  const slots = draft.slots.length > 0 ? draft.slots : all;
  return (
    <WeekEditor all={all} weekStart={weekStart} weeks={weeks} top={top} notice={gone > 0 ? m.checkout.gone(gone) : null}
      liked={liked.map(({ menuId, name, image, price, role, offer }) => ({ menuId, name, image, price, extra: isExtra(role), closed: offer === null }))}
      days={slots.map((slot) => ({
        slot,
        dishes: meals.find((meal) => sameSlot(meal, slot))?.dishes.map(({ menuId, name, image, price, role }) =>
          ({ menuId, name, image, price, extra: isExtra(role) })) ?? [],
      }))}>
      {saved}
    </WeekEditor>
  );
}

/** Whether there is anything to put together: a liked dish, or one in the week */
export const isStarted = (draft: OrderDraft | null): draft is OrderDraft =>
  draft !== null && (draft.meals.length > 0 || draft.liked.length > 0 || draft.gone > 0);

/** Total and the way to the order review */
export function DecideFooter({ draft, allergens, m }: {
  draft: OrderDraft; /** Names of what is left out. null if never answered */ allergens: string[] | null; m: Messages;
}) {
  const { proposalId, meals, subtotal, shipping } = draft;
  const count = meals.reduce((sum, meal) => sum + meal.dishes.length, 0);
  return (
    <footer className={styles.footer}>
      <Link className={`muted ${styles.allergens}`} href={allergensPath()} scroll={false}>{m.orders.allergens(allergens)}</Link>
      <div className={styles.pay}>
        <p><b>{m.orders.total(subtotal + shipping)}</b><span className="muted">{m.orders.placed(count)} {m.orders.shipping(shipping)}</span></p>
        {proposalId && count > 0 ? <Link className="button" href={allergens === null ? allergensPath(`/checkout/${proposalId}`) : `/checkout/${proposalId}`}>{m.cards.confirm}</Link>
          : <button type="button" className="button" disabled>{m.cards.confirm}</button>}
      </div>
    </footer>
  );
}
