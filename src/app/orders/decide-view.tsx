import Link from "next/link";
import { allergensPath } from "@/app/me/allergens/path";
import { MealImage } from "@/components/cards/meal-row";
import type { Messages } from "@/lib/i18n/messages";
import { allSlots, type OrderDraft } from "@/lib/order-draft";
import { misfitOf, sameSlot } from "@/lib/planner";
import type { Allergen, Offer, Plan, Preferences } from "@/lib/types";
import { dropPlan, usePlan } from "./actions";
import styles from "./orders.module.css";
import { PlanButton } from "./plan-button";
import { type Dish, WeekEditor } from "./week-editor";

const isExtra = (role: Offer["role"]) => role === "side" || role === "staple";

/** Plans saved before Orders was the place to choose days. Their meals go into the order with one tap */
function SavedPlans({ plans, m }: { plans: Plan[]; m: Messages }) {
  return (
    <section className={styles.group}>
      <h2>{m.orders.plans}</h2>
      {plans.map(({ groupId, proposalId, weekStart, meals, total }) => {
        const dishes = meals.flatMap((meal) => meal.dishes);
        const title = m.orders.planTitle(meals[0]?.date ?? weekStart, meals.at(-1)?.date ?? weekStart, dishes.length);
        return (
          <div key={groupId} className={`card ${styles.saved}`}>
            <div className={styles.between}><h3>{title}</h3><b>{m.yen(total)}</b></div>
            <div className={styles.pictures}>
              {dishes.map((dish, i) => <MealImage key={i} src={dish.image} width={56} />)}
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
export function DecideView({ draft, plans, prefs, allergens, top, m }: {
  draft: OrderDraft | null; plans: Plan[]; prefs: Preferences; allergens: Allergen[]; top: React.ReactNode; m: Messages;
}) {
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
  const misfit = (offer: Offer | null): Dish["misfit"] => {
    const problem = offer && misfitOf(offer, prefs);
    if (!problem) return null;
    if (problem === "receive") return { short: m.orders.only[offer.method], why: m.orders.onlyWhy[offer.method], include: offer.method };
    const names = m.list(allergens.filter(({ id }) => prefs.excludedAllergens.includes(id) && offer.allergens.includes(id)).map(({ name }) => name));
    return { short: names, why: m.orders.excludedWhy(names), include: null };
  };
  // What can be chosen comes first
  const rank = (dish: { closed: boolean; misfit: unknown }) => (dish.closed ? 2 : dish.misfit ? 1 : 0);
  const slots = draft.slots.length > 0 ? draft.slots : all;
  return (
    <WeekEditor all={all} weekStart={weekStart} weeks={weeks} canUndo={draft.canUndo} top={top} notice={gone > 0 ? m.checkout.gone(gone) : null}
      liked={liked.map(({ menuId, name, image, price, role, offer }) => ({ menuId, name, image, price, extra: isExtra(role), closed: offer === null, misfit: misfit(offer) }))
        .sort((a, b) => rank(a) - rank(b))}
      days={slots.map((slot) => ({
        slot,
        dishes: meals.find((meal) => sameSlot(meal, slot))?.dishes.map((dish) =>
          ({ menuId: dish.menuId, name: dish.name, image: dish.image, price: dish.price, extra: isExtra(dish.role), misfit: misfit(dish) })) ?? [],
      }))}>
      {saved}
    </WeekEditor>
  );
}

/** Whether there is anything to put together: a liked dish, one in the week, or a change to take back */
export const isStarted = (draft: OrderDraft | null): draft is OrderDraft =>
  draft !== null && (draft.meals.length > 0 || draft.liked.length > 0 || draft.gone > 0 || draft.canUndo);

/** Total and the way to the order review */
export function DecideFooter({ draft, prefs, allergens, m }: {
  draft: OrderDraft; prefs: Preferences; /** Names of what is left out. null if never answered */ allergens: string[] | null; m: Messages;
}) {
  const { proposalId, meals, subtotal, shipping } = draft;
  const dishes = meals.flatMap((meal) => meal.dishes);
  const count = dishes.length;
  // The order review checks this again
  const misfits = dishes.filter((dish) => misfitOf(dish, prefs)).length;
  return (
    <footer className={styles.footer}>
      <Link className={`muted ${styles.allergens}`} href={allergensPath()} scroll={false}>{m.orders.allergens(allergens)}</Link>
      {misfits > 0 && <p id="misfits" className={styles.closed} role="status">{m.orders.misfits(misfits)}</p>}
      <div className={styles.pay}>
        <p><b>{m.orders.total(subtotal + shipping)}</b><span className="muted">{m.orders.placed(count)} {m.orders.shipping(shipping)}</span></p>
        {proposalId && count > 0 && misfits === 0 ? <Link className="button" href={allergens === null ? allergensPath(`/checkout/${proposalId}`) : `/checkout/${proposalId}`}>{m.cards.confirm}</Link>
          : <button type="button" className="button" disabled aria-describedby={misfits > 0 ? "misfits" : undefined}>{m.cards.confirm}</button>}
      </div>
    </footer>
  );
}
