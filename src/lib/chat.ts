import "server-only";
import { mealsIn } from "./budget";
import { addDays, jstDate, mondayOf } from "./dates";
import { DEFAULT_LOCALE, type Locale } from "./i18n/locales";
import { findOffers, findWeekOffers } from "./offers";
import {
  buildPlan, type BuiltPlan, findCandidates, NO_TASTE, sameSlot, usableOffers, wantedSlots, weekStock,
} from "./planner";
import { getDraft } from "./order-draft";
import { getPlanningRules } from "./settings";
import type {
  DateString, Meal, MealSlot, Offer, PlanMeal, PlanningRules, Preferences,
  SearchConditions, Shortage, Taps,
} from "./types";

// The set of dishes that Plan offers. It is built from the settings each time and only stored once it goes into Orders.

const WEEKS_AHEAD = 4;
const BUDGET_STEP = 100;

// Find candidates ----------------------------------------------------------

type Week = { weekStart: DateString; offers: Offer[]; slots: MealSlot[]; plan: BuiltPlan };

/** The week to build, when some of it is already decided. count is how many meals to pick */
type Rest = { weekStart?: DateString; taken?: MealSlot[]; count?: number };

const firstWeek = (now: Date) => addDays(mondayOf(jstDate(now)), 7);

/** Everything that can be ordered for the next 4 weeks, or for the given one */
const loadOffers = (prefs: Preferences, conditions: SearchConditions, now: Date, locale: Locale, weekStart?: DateString) =>
  weekStart ? findWeekOffers(prefs, conditions, weekStart, now, locale)
    : findOffers(prefs, conditions, addDays(firstWeek(now), -7), addDays(firstWeek(now), 7 * WEEKS_AHEAD), now, locale);

/**
 * The first of the next 4 weeks that fills every wanted meal, or else the week that fills the most.
 * Plans are counted by building them, because stock and variety limits apply across the whole week.
 */
function findWeek(
  conditions: SearchConditions, offers: Offer[], now: Date, rules: PlanningRules, { weekStart: fixed, taken = [], count }: Rest = {},
): Week {
  const weekAt = (i: number): Week => {
    const weekStart = fixed ?? addDays(firstWeek(now), 7 * i);
    const stock = weekStock(offers, weekStart);
    const slots = wantedSlots(conditions, weekStart).filter((slot) => !taken.some((t) => sameSlot(t, slot))).slice(0, count);
    return { weekStart, offers: stock, slots, plan: buildPlan(conditions, stock, weekStart, rules, { slots }) };
  };

  let best = weekAt(0);
  for (let i = 1; !fixed && i < WEEKS_AHEAD && best.plan.missing > 0; i++) {
    const next = weekAt(i);
    if (next.plan.missing < best.plan.missing) best = next;
  }
  return best;
}

// Build the result ---------------------------------------------------------

/** How many meals are missing, and the lowest price of one meal that adds some */
function findShortage(conditions: SearchConditions, { offers, weekStart, slots, plan: { missing } }: Week, rules: PlanningRules): Shortage | null {
  if (missing === 0) return null;
  const missingAt = (budget: number) => buildPlan({ ...conditions, budget }, offers, weekStart, rules, { slots }).missing;
  if (missingAt(Infinity) === missing) return { missing, raise: null };
  // Found by halving. The priciest meal always adds some
  const anyPrice = { ...conditions, budget: Infinity };
  const { bySlot } = findCandidates(anyPrice, usableOffers(anyPrice, offers), slots, rules);
  const priciest = Math.max(...bySlot.flat().map((meal) => meal.price));
  let [low, high] = [0, Math.ceil((priciest - conditions.budget) / BUDGET_STEP)];
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (missingAt(conditions.budget + middle * BUDGET_STEP) < missing) high = middle;
    else low = middle;
  }
  const budget = conditions.budget + high * BUDGET_STEP;
  return { missing, raise: { budget, count: missing - missingAt(budget) } };
}

/** The conditions for building a week from the saved preferences, the taps, and the dishes the person likes */
export function weeklyConditions(
  prefs: Preferences, { levels, swapped, kinds }: Pick<Taps, "levels" | "swapped" | "kinds"> = { ...NO_TASTE, kinds: [] }, likes: string[] = [],
): SearchConditions {
  return {
    mode: "plan",
    lunchDays: prefs.lunchDays,
    dinnerDays: prefs.dinnerDays,
    budget: prefs.mealBudget,
    kinds,
    goal: prefs.nutritionGoal,
    maxEffort: prefs.maxEffort,
    priorities: prefs.priorities,
    method: "any",
    freshMethod: prefs.freshMethod,
    taste: { likes, swapped, levels },
  };
}

/** What Orders has. meals are on days, all in one week, and placed are their menus. likes only steer what is suggested */
export type InOrders = { likes: string[]; placed: string[]; weekStart?: DateString; meals: Meal[] };
export const NOTHING_PICKED: InOrders = { likes: [], placed: [], meals: [] };

const isExtra = ({ role }: Offer) => role === "side" || role === "staple";
/** How many meals the week still lacks. Sides and staples alone are not a meal */
const countMissing = (prefs: Preferences, { meals }: InOrders) =>
  Math.max(0, mealsIn(prefs) - meals.filter((meal) => !meal.dishes.every(isExtra)).length);

/** wanted is how many meals the week still lacks, and meals the ones that were found */
export type PlannedWeek = { wanted: number; meals: PlanMeal[]; shipping: number; shortage: Shortage | null };

async function prepare(prefs: Preferences, taps: Taps, picked: InOrders, locale: Locale, now: Date) {
  const conditions = weeklyConditions(prefs, taps, [...picked.likes, ...picked.placed]);
  const { weekStart, meals: taken } = picked;
  const [rules, all] = await Promise.all([getPlanningRules(), loadOffers(prefs, conditions, now, locale, weekStart)]);
  const count = countMissing(prefs, picked);
  // Dishes that are in the week already are not suggested again
  const offers = all.filter((offer) => isExtra(offer) || !picked.placed.includes(offer.menuId));
  const build = (swapped: string[]) =>
    findWeek({ ...conditions, taste: { ...conditions.taste!, swapped } }, offers, now, rules, { weekStart, taken, count });
  return { conditions, rules, build, count };
}

export async function getInOrders(userId: string, prefs: Preferences, locale: Locale, now = new Date()): Promise<InOrders> {
  const { weekStart, meals, liked } = await getDraft(userId, prefs, locale, now);
  return {
    likes: liked.map((item) => item.menuId), placed: meals.flatMap((meal) => meal.dishes.map((dish) => dish.menuId)),
    weekStart: meals.length > 0 ? weekStart : undefined, meals,
  };
}

/** The dishes that fill what the week still lacks. Stores nothing. The same input always gives the same dishes */
export async function planWeek(
  prefs: Preferences, taps: Taps, picked: InOrders, locale: Locale, now = new Date(),
): Promise<PlannedWeek> {
  const { conditions, rules, build, count } = await prepare(prefs, taps, picked, locale, now);
  const week = build(taps.swapped);
  const { meals, shipping } = week.plan;
  return { wanted: count, meals, shipping, shortage: findShortage(conditions, week, rules) };
}

/**
 * Passes over the dishes that are shown now, and returns every dish to pass over from now on.
 * With too few dishes to fill the week again, the ones passed over first come back. null if there is no other set.
 */
export async function swapWeek(
  prefs: Preferences, taps: Taps, picked: InOrders, now = new Date(),
): Promise<string[] | null> {
  const { build } = await prepare(prefs, taps, picked, DEFAULT_LOCALE, now);
  const shown = build(taps.swapped).plan.meals.map((meal) => meal.dishes[0]!.menuId);
  const passed = [...taps.swapped.filter((id) => !shown.includes(id)), ...shown];
  for (let i = 0; i < passed.length; i++) {
    const swapped = passed.slice(i);
    if (build(swapped).plan.meals.length >= shown.length) return swapped;
  }
  return null;
}
