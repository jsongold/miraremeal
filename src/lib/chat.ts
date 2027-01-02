import "server-only";
import { addDays, jstDate, mondayOf } from "./dates";
import { DEFAULT_LOCALE, type Locale } from "./i18n/locales";
import { findOffers, findWeekOffers } from "./offers";
import {
  buildPlan, type BuiltPlan, findCandidates, usableOffers, wantedDates, weekStock,
} from "./planner";
import { getDraft, type OrderDraft } from "./order-draft";
import type { SearchQuery } from "./search";
import { getPlanningRules, isAgentStopped } from "./settings";
import type {
  DateString, Meal, Offer, PlanMeal, PlanningRules, Preferences,
  SearchConditions, Taps,
} from "./types";

// The set of dishes that Plan offers. It is built from the settings each time and only stored once it goes into Orders.

const WEEKS_AHEAD = 4;

// Find candidates ----------------------------------------------------------

type Week = { weekStart: DateString; offers: Offer[]; dates: DateString[]; plan: BuiltPlan };

/** The week to build, when some of it is already decided. count is how many meals to pick */
type Rest = { weekStart?: DateString; taken?: Meal[]; count?: number };

export const firstWeek = (now: Date) => addDays(mondayOf(jstDate(now)), 7);

/** Everything that can be ordered for the next 4 weeks, or for the given one */
const loadOffers = async (prefs: Preferences, conditions: SearchConditions, now: Date, locale: Locale, weekStart?: DateString) =>
  // The operator can stop the picks. Search keeps working
  (await isAgentStopped()) ? []
    : weekStart ? findWeekOffers(prefs, conditions, weekStart, now, locale)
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
    const dates = wantedDates(conditions, weekStart).filter((date) => !taken.some((meal) => meal.date === date)).slice(0, count);
    return { weekStart, offers: stock, dates, plan: buildPlan(conditions, stock, weekStart, rules, { dates }) };
  };

  let best = weekAt(0);
  for (let i = 1; !fixed && i < WEEKS_AHEAD && best.plan.missing > 0; i++) {
    const next = weekAt(i);
    if (next.plan.missing < best.plan.missing) best = next;
  }
  return best;
}

// Build the result ---------------------------------------------------------

/** What was chosen in Search, to pick only from that */
export type Only = Partial<Pick<SearchQuery, "kind" | "level" | "price">>;

/** The conditions for building a week from the saved preferences, the dishes to pass over, and the dishes the person likes */
export function weeklyConditions(
  prefs: Preferences, { swapped }: Pick<Taps, "swapped"> = { swapped: [] }, likes: string[] = [], only: Only = {},
): SearchConditions {
  return {
    mode: "plan",
    days: prefs.days,
    budget: only.price ?? prefs.mealBudget,
    kinds: only.kind ?? [],
    goal: prefs.nutritionGoal,
    maxEffort: prefs.maxEffort,
    priorities: prefs.priorities,
    taste: { likes, swapped, levels: only.level ?? [] },
  };
}

/** What Orders has. meals are on days, all in one week, and placed are their menus. likes only steer what is suggested */
export type InOrders = { likes: string[]; placed: string[]; weekStart?: DateString; meals: Meal[] };
export const NOTHING_PICKED: InOrders = { likes: [], placed: [], meals: [] };

const isExtra = ({ role }: Offer) => role === "side" || role === "staple";
/** How many meals the week still lacks. Sides and staples alone are not a meal */
export const countMissing = (prefs: Preferences, { meals }: InOrders) =>
  Math.max(0, prefs.days.length - meals.filter((meal) => !meal.dishes.every(isExtra)).length);

/** wanted is how many meals the week still lacks, and meals the ones that were found */
export type PlannedWeek = { wanted: number; meals: PlanMeal[]; shipping: number; missing: number };

async function prepare(prefs: Preferences, picked: InOrders, locale: Locale, now: Date, only: Only) {
  const conditions = weeklyConditions(prefs, undefined, [...picked.likes, ...picked.placed], only);
  const { weekStart, meals: taken } = picked;
  const [rules, all] = await Promise.all([getPlanningRules(), loadOffers(prefs, conditions, now, locale, weekStart)]);
  const count = countMissing(prefs, picked);
  // Dishes that are in the week already are not suggested again
  const offers = all.filter((offer) => isExtra(offer) || !picked.placed.includes(offer.menuId));
  const build = (swapped: string[]) =>
    findWeek({ ...conditions, taste: { ...conditions.taste!, swapped } }, offers, now, rules, { weekStart, taken, count });
  /** Without passing over dishes when that alone leaves days empty, as after choosing other conditions */
  const current = (swapped: string[]) => {
    const [week, all] = [build(swapped), build([])];
    return all.plan.meals.length > week.plan.meals.length ? all : week;
  };
  return { build, current, count };
}

export function toInOrders(draft: OrderDraft | null): InOrders {
  if (!draft) return NOTHING_PICKED;
  const { weekStart, meals, liked } = draft;
  return {
    likes: liked.map((item) => item.menuId), placed: meals.flatMap((meal) => meal.dishes.map((dish) => dish.menuId)),
    weekStart: meals.length > 0 ? weekStart : undefined, meals,
  };
}

export const getInOrders = async (userId: string, prefs: Preferences, locale: Locale, now = new Date()): Promise<InOrders> =>
  toInOrders(await getDraft(userId, prefs, locale, now));

/** The dishes that fill what the week still lacks. Stores nothing. The same input always gives the same dishes */
export async function planWeek(
  prefs: Preferences, taps: Taps, picked: InOrders, locale: Locale, now = new Date(), only: Only = {},
): Promise<PlannedWeek> {
  const { current, count } = await prepare(prefs, picked, locale, now, only);
  const { meals, shipping, missing } = current(taps.swapped).plan;
  return { wanted: count, meals, shipping, missing };
}

/** Menu IDs that suit the preferences and the likes best, for next week. Without the dishes that are liked or in Orders already */
export async function recommendDishes(prefs: Preferences, { likes, placed }: InOrders, locale: Locale, now = new Date()): Promise<string[]> {
  const conditions = weeklyConditions(prefs, undefined, likes);
  const weekStart = firstWeek(now);
  const [rules, all] = await Promise.all([getPlanningRules(), loadOffers(prefs, conditions, now, locale, weekStart)]);
  const known = [...likes, ...placed];
  const { byDate } = findCandidates(conditions, usableOffers(conditions, all.filter((offer) => isExtra(offer) || !known.includes(offer.menuId))),
    wantedDates(conditions, weekStart), rules, all.filter((offer) => likes.includes(offer.menuId)));
  return [...new Set(byDate.flat().sort((a, b) => b.score - a.score).map((meal) => meal.dishes[0]!.menuId))];
}

/**
 * Passes over the dishes that are shown now, and returns every dish to pass over from now on.
 * With too few dishes to fill the week again, the ones passed over first come back. null if there is no other set.
 */
export async function swapWeek(
  prefs: Preferences, taps: Taps, picked: InOrders, now = new Date(), only: Only = {},
): Promise<string[] | null> {
  const { build, current } = await prepare(prefs, picked, DEFAULT_LOCALE, now, only);
  const shown = current(taps.swapped).plan.meals.map((meal) => meal.dishes[0]!.menuId);
  const passed = [...taps.swapped.filter((id) => !shown.includes(id)), ...shown];
  for (let i = 0; i < passed.length; i++) {
    const swapped = passed.slice(i);
    if (build(swapped).plan.meals.length >= shown.length) return swapped;
  }
  return null;
}
