"use client";

import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import { MealImage } from "@/components/cards/meal-row";
import { Icon } from "@/components/icon";
import { useMessages } from "@/lib/i18n/client";
import {
  checkChange, lacksStaple, mealMinutes, mealNutrition, mealPrice, sameSlot, shippingOf, tuneWeek, withDish,
} from "@/lib/planner";
import type { MealEditorData } from "@/lib/proposals";
import type { Level, Meal, Offer, Priority } from "@/lib/types";
import { changeMeal } from "../../actions";
import styles from "./meal-editor.module.css";

const totalOf = (meals: Meal[]) => meals.reduce((sum, m) => sum + mealPrice(m), 0) + shippingOf(meals);
const idsOf = (meal: Meal) => meal.dishes.map((d) => d.id).sort().join();

/** Pick the main and sides of a meal while seeing the change in price and work. adding is a dish brought from the item page */
export function MealEditor({ plan, meal, offers, candidates, levels, rules, adding }: MealEditorData & { adding?: Offer }) {
  const messages = useMessages();
  const m = messages.meal;
  const [dishes, setDishes] = useState(() => (adding ? withDish(meal.dishes, adding, candidates) : meal.dishes));
  const [tip, setTip] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const { date, mealTime } = meal;
  const selected: Meal = { date, mealTime, dishes };
  const main = dishes[0]!;
  const extras = dishes.slice(1);
  const level = main.level;
  const weekWith = (next: Meal) => plan.meals.map((other): Meal => (sameSlot(other, meal) ? next : other));
  const change = {
    priceDiff: totalOf(weekWith(selected)) - totalOf(plan.meals),
    minutesDiff: mealMinutes(selected) - mealMinutes(meal),
  };
  const same = idsOf(selected) === idsOf(meal);
  const week = checkChange(plan.meals, plan.meals.indexOf(meal), selected, { ...rules, budget: plan.conditions.budget });
  const violation = !same && typeof week === "string" ? messages.cards.failures[week] : null;

  const mains = (of: Level) => offers.filter((o) => o.level === of && (o.role === "main" || o.role === "set"));
  const additions = (["side", "staple"] as const).flatMap((role) => offers.filter((o) => o.role === role));
  const nutrition = mealNutrition(selected);
  const cooking = dishes.filter((d) => d.needsCooking);

  function choose(next: Offer[]) {
    setDishes(next);
    setTip(null);
    setError(null);
  }

  /** A full meal stands alone. A main keeps the current side and staple, or else follows the candidates */
  function chooseMain(next: Offer) {
    choose(withDish(dishes, next, candidates));
  }

  function chooseLevel(next: Level) {
    const best = candidates.find((c) => c.dishes[0]!.level === next)?.dishes[0] ?? mains(next)[0];
    if (best && next !== level) chooseMain(best);
  }

  /** At most one side and one staple */
  function toggle(offer: Offer) {
    choose(extras.some((d) => d.id === offer.id)
      ? dishes.filter((d) => d.id !== offer.id)
      : withDish(dishes, offer, candidates));
  }

  function tune(by: Priority) {
    const week = weekWith(selected);
    const found = tuneWeek(week, week.map((m) => (sameSlot(m, meal) ? candidates : [])), by, plan.conditions, rules);
    if (!found) return setTip(m.noBetter);
    choose(found.meal.dishes);
  }

  function submit(offerIds: string[] | null) {
    setError(null);
    startTransition(async () => {
      try {
        const message = await changeMeal(plan.proposalId, plan.groupId, { date, mealTime }, offerIds);
        startTransition(() => setError(message));
      } catch (thrown) {
        unstable_rethrow(thrown);
        startTransition(() => setError(messages.chat.networkError));
      }
    });
  }

  const workOf = (o: Offer) =>
    o.level === 4 ? o.providerName : m.optionWork(o.homeMinutes, o.needsCooking, m.storages[o.storageId]);

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <Link className="back" href={`/chat#${plan.groupId}`}><Icon name="back" />{messages.nav.chat}</Link>
        <h1>{m.title(date, mealTime)}</h1>
        <span className="muted">{messages.date(date)}</span>
      </header>

      <div className={styles.body}>
        <div className={styles.plate}>
          {dishes.map((d) => <MealImage key={d.id} src={d.image} width={dishes.length > 1 ? 104 : 160} />)}
        </div>

        <div className={styles.tunings} role="group" aria-label={messages.cards.tune}>
          {(["price", "quality", "ease"] as const).map((by) => (
            <button key={by} type="button" className="chip" onClick={() => tune(by)}>{messages.cards.tunings[by]}</button>
          ))}
        </div>

        <section aria-label={m.level}>
          <div className={styles.levels}>
            {levels.map(({ id, name }) => (
              <button key={id} type="button" className="chip" aria-pressed={id === level}
                disabled={id !== level && mains(id).length === 0} onClick={() => chooseLevel(id)}>
                {name}
              </button>
            ))}
          </div>
          <p className="muted">{levels.find((l) => l.id === level)?.description}</p>
          {levels.some((l) => mains(l.id).length === 0) && <p className="muted">{m.limited}</p>}
        </section>

        <fieldset className={styles.group}>
          <legend><h2>{main.role === "set" ? m.complete : m.main}</h2></legend>
          {mains(level).map((offer) => (
            <label key={offer.id} className={styles.option}>
              <input type="radio" name="main" checked={offer.id === main.id} onChange={() => chooseMain(offer)} />
              <span><b>{offer.name}</b><span className="muted">{workOf(offer)}</span></span>
              <b>{messages.yen(offer.price)}</b>
            </label>
          ))}
        </fieldset>

        {main.role === "main" && additions.length > 0 && (
          <fieldset className={styles.group}>
            <legend><h2>{m.additions}</h2></legend>
            <div className={styles.additions}>
              {additions.map((offer) => (
                <label key={offer.id} className={styles.addition}>
                  <input type="checkbox" checked={extras.some((d) => d.id === offer.id)} onChange={() => toggle(offer)} />
                  <MealImage src={offer.image} width={72} />
                  <b>{offer.name}</b>
                  <span>{messages.yen(offer.price)}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {lacksStaple(selected) && <p className="muted">{messages.cards.noStaple}</p>}
        {cooking.map((dish) => (
          <section key={dish.id} className={styles.steps}>
            <h2>{messages.cards.work(dish.homeMinutes, true)}</h2>
            <ol>{dish.cookingSteps.map((step) => <li key={step}>{step}</li>)}</ol>
            <p>{messages.cards.cookThrough}</p>
          </section>
        ))}
        <button type="button" className={styles.remove} disabled={pending} onClick={() => submit(null)}>{m.remove}</button>
      </div>

      <footer className={styles.footer}>
        <dl className={styles.totals}>
          <div><dt>{m.totals.price}</dt><dd>{messages.yen(mealPrice(selected))}</dd></div>
          <div><dt>{m.totals.minutes}</dt><dd>{m.minutes(mealMinutes(selected))}</dd></div>
          <div><dt>{m.totals.protein}</dt><dd>{Math.round(nutrition.protein)}g</dd></div>
          <div><dt>{m.totals.salt}</dt><dd>{nutrition.salt.toFixed(1)}g</dd></div>
        </dl>
        <p role="status">{[tip, same ? m.same : m.compare(change)].filter(Boolean).join(messages.sentenceGap)}</p>
        {(error ?? violation) && <p className="error" role="alert">{error ?? violation}</p>}
        <button type="button" className="button" disabled={pending || same || violation !== null}
          onClick={() => submit(dishes.map((d) => d.id))}>
          {pending ? m.submitting : m.submit}
        </button>
      </footer>
    </main>
  );
}
