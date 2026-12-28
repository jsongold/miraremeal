import "server-only";
import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { mealsIn } from "./budget";
import { addDays, jstDate, mondayOf } from "./dates";
import { db } from "./db";
import { DEFAULT_LOCALE, type Locale } from "./i18n/locales";
import { findOffers, findWeekOffers, getOffers } from "./offers";
import {
  buildPlan, type BuiltPlan, findCandidates, NO_TASTE, placeItem, sameSlot, shippingOf, usableOffers, wantedSlots, weekStock,
} from "./planner";
import { addVersion, getPlans, insertProposal } from "./proposals";
import { getDraft, getPickedMenus } from "./order-draft";
import { getPlanningRules } from "./settings";
import type {
  CartProblem, DateString, Meal, MealSlot, MealTime, Offer, Picked, Plan, PlanMeal, PlanningRules, Preferences,
  SearchConditions, Shortage, Taps, Taste,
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

function pickedFrom(meals: Pick<PlanMeal, "mealTime">[]): Picked {
  const times = (["lunch", "dinner"] satisfies MealTime[]).filter((time) => meals.some((m) => m.mealTime === time));
  return { count: meals.length, meals: times };
}

/** How many meals are missing and why */
function findShortage(conditions: SearchConditions, { offers, weekStart, slots, plan: { missing } }: Week, rules: PlanningRules): Shortage | null {
  if (missing === 0) return null;
  const missingAt = (budget: number) => buildPlan({ ...conditions, budget }, offers, weekStart, rules, { slots }).missing;
  const anyPrice = { ...conditions, budget: Infinity };
  const { bySlot } = findCandidates(anyPrice, usableOffers(anyPrice, offers), slots, rules);
  const unfillable = Math.min(missing, missingAt(Infinity));
  const overBudget = missing - unfillable;
  const noOffer = Math.min(unfillable, bySlot.filter((meals) => meals.length === 0).length);
  const noVariety = unfillable - noOffer;

  let raise: Shortage["raise"] = null;
  if (overBudget > 0) {
    // The lowest price that fills more, found by halving. The priciest meal always does
    const priciest = Math.max(...bySlot.flat().map((meal) => meal.price));
    let [low, high] = [0, Math.ceil((priciest - conditions.budget) / BUDGET_STEP)];
    while (high - low > 1) {
      const middle = Math.floor((low + high) / 2);
      if (missingAt(conditions.budget + middle * BUDGET_STEP) < missing) high = middle;
      else low = middle;
    }
    const budget = conditions.budget + high * BUDGET_STEP;
    raise = { budget, count: missing - missingAt(budget) };
  }
  // Older code reads extraBudget, and shows no advice when it is null
  return { missing, overBudget, raise, extraBudget: null, noOffer, noVariety, maxProviders: rules.maxProviders };
}

// Write --------------------------------------------------------------------

type Suggested = Pick<Plan, "source" | "weekStart" | "conditions"> & {
  plan: { meals: PlanMeal[]; shipping: number };
  excluded: string[];
  shortage: Shortage | null;
};

/** Older code shows this row as a chat entry, so it keeps every value that code reads */
async function addMessage(
  tx: TransactionSql, userId: string, now: Date, groupId: string, { plan, excluded, shortage }: Omit<Suggested, "source">,
): Promise<void> {
  await tx`
    insert into chat_messages (user_id, kind, payload, created_at)
    values (${userId}, 'proposal', ${tx.json({ groupId, picked: pickedFrom(plan.meals), excluded, shortage })}, ${now})`;
}

/** Stores a proposal and its message, and returns its ID. Returns null and does nothing if the week already has a suggestion */
async function addProposal(tx: TransactionSql, userId: string, now: Date, proposal: Suggested): Promise<string | null> {
  const { source, weekStart, conditions, plan } = proposal;
  const groupId = randomUUID();
  const created = await insertProposal(tx, userId, now, {
    groupId, version: 1, source, weekStart, conditions, meals: plan.meals, shipping: plan.shipping, savedAt: null,
  });
  if (created) await addMessage(tx, userId, now, groupId, proposal);
  return created;
}

/** Updates the current suggestion with a new version, or adds one if there is none */
async function storeSuggestion(
  tx: TransactionSql, userId: string, now: Date, current: Plan | null, next: Omit<Suggested, "source">,
): Promise<string> {
  if (!current) return (await addProposal(tx, userId, now, { source: "panel", ...next }))!;
  const { weekStart, conditions, plan: { meals, shipping } } = next;
  const { groupId, proposalId } = current;
  const created = await addVersion(tx, userId, now, proposalId, {
    groupId, source: "panel", weekStart, conditions, meals, shipping,
  });
  if (!created) throw new Error("The suggestion changed while it was being updated");
  await addMessage(tx, userId, now, groupId, next);
  return created;
}

/** The conditions for building a week from the saved preferences, the taps, and the dishes already picked */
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

/** What is already in Orders. meals are the ones with a day, all in one week, and menuIds every dish with or without a day */
export type InOrders = { menuIds: string[]; weekStart?: DateString; meals: Meal[] };
export const NOTHING_PICKED: InOrders = { menuIds: [], meals: [] };

/** How many meals the week still lacks. Sides and staples do not count as a meal */
async function countMissing(prefs: Preferences, { menuIds }: InOrders): Promise<number> {
  if (menuIds.length === 0) return mealsIn(prefs);
  const [row] = await db()<{ count: number }[]>`
    select count(*)::int as count from menus where id = any(${menuIds}::uuid[]) and role in ('set', 'main')`;
  return Math.max(0, mealsIn(prefs) - row!.count);
}

/** wanted is how many meals the week still lacks, and meals the ones that were found */
export type PlannedWeek = { wanted: number; meals: PlanMeal[]; shipping: number; shortage: Shortage | null };

async function prepare(prefs: Preferences, taps: Taps, picked: InOrders, locale: Locale, now: Date) {
  const conditions = weeklyConditions(prefs, taps, picked.menuIds);
  const { weekStart, meals: taken } = picked;
  const [rules, offers, count] = await Promise.all([
    getPlanningRules(), loadOffers(prefs, conditions, now, locale, weekStart), countMissing(prefs, picked),
  ]);
  const build = (swapped: string[]) =>
    findWeek({ ...conditions, taste: { ...conditions.taste!, swapped } }, offers, now, rules, { weekStart, taken, count });
  return { conditions, rules, build, count };
}

export async function getInOrders(userId: string, prefs: Preferences, locale: Locale, now = new Date()): Promise<InOrders> {
  const [menus, { weekStart, meals }] = await Promise.all([getPickedMenus(userId), getDraft(userId, prefs, locale, now)]);
  return { menuIds: menus.map(({ menuId }) => menuId), weekStart: menus.length > 0 ? weekStart : undefined, meals };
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

// Put one item in the stored suggestion ------------------------------------

/** The one suggestion that taps update: the last one that can still be changed, and why meals are missing */
export async function getCurrentSuggestion(
  userId: string, locale: Locale, now = new Date(),
): Promise<{ plan: Plan; shortage: Shortage | null } | null> {
  const [row] = await db()<{ groupId: string; shortage: Shortage | null }[]>`
    select p.group_id, c.payload -> 'shortage' as shortage from chat_messages c
    join proposals p on p.user_id = c.user_id and p.group_id = (c.payload ->> 'groupId')::uuid
    where c.user_id = ${userId} and c.kind = 'proposal' and p.status = 'proposed'
      and p.week_start >= ${mondayOf(jstDate(now))}::date
    order by c.id desc limit 1`;
  const [plan] = row ? await getPlans(userId, [row.groupId], locale) : [];
  return row && plan ? { plan, shortage: row.shortage } : null;
}

const menusOf = (meals: PlanMeal[]) => meals.flatMap((meal) => meal.dishes.map((d) => d.menuId));

/**
 * Puts an item in the current suggestion where it fits. Without a suggestion, builds a week around it.
 * Returns why it does not fit, or null when done.
 */
export async function addToCart(
  userId: string, prefs: Preferences, item: Offer, now = new Date(),
): Promise<CartProblem | null> {
  const { menuId } = item;
  const rules = await getPlanningRules();
  const current = (await getCurrentSuggestion(userId, DEFAULT_LOCALE, now))?.plan ?? null;
  const conditions: SearchConditions = current?.conditions ?? weeklyConditions(prefs);
  if (item.allergens.some((id) => prefs.excludedAllergens.includes(id))) return "excluded";
  if (current?.meals.some((meal) => meal.dishes.some((d) => d.menuId === menuId))) return "already";

  const { weekStart, offers, plan } = current
    ? {
        weekStart: current.weekStart, plan: current,
        offers: weekStock(await findWeekOffers(prefs, conditions, current.weekStart, now, DEFAULT_LOCALE), current.weekStart),
      }
    : findWeek(conditions, await loadOffers(prefs, conditions, now, DEFAULT_LOCALE), now, rules);
  let { meals }: { meals: PlanMeal[] } = plan;
  if (!meals.some((meal) => meal.dishes.some((d) => d.menuId === menuId))) {
    const own = offers.filter((o) => o.menuId === menuId);
    if (own.length === 0) {
      if (item.orderDeadline <= now || item.remaining <= 0) return "unavailable";
      const any = { maxEffort: "cook", method: "any", freshMethod: conditions.freshMethod } as const;
      const loose = weekStock(await findWeekOffers(prefs, any, weekStart, now, DEFAULT_LOCALE), weekStart);
      return loose.some((o) => o.menuId === menuId) ? "conditions" : "week";
    }
    const slots = wantedSlots(conditions, weekStart);
    const candidates = findCandidates(conditions, usableOffers(conditions, offers), slots, rules);
    const placed = placeItem(meals, slots, own, [], candidates, { ...rules, budget: conditions.budget });
    if (typeof placed === "string") return placed;
    ({ meals } = placed);
  }
  await db().begin((tx) => storeSuggestion(tx, userId, now, current, {
    weekStart, conditions, plan: { meals, shipping: shippingOf(meals) }, excluded: prefs.excludedAllergens, shortage: null,
  }));
  return null;
}

/** The offer to put in the plan, or null if the shop no longer has it */
export async function getItem(offerId: string): Promise<Offer | null> {
  return (await getOffers([offerId], DEFAULT_LOCALE))[0] ?? null;
}
