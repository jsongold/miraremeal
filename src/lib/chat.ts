import "server-only";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { TransactionSql } from "postgres";
import { addDays, jstDate, mondayOf } from "./dates";
import { db } from "./db";
import { DEFAULT_LOCALE, type Locale } from "./i18n/locales";
import { findOffers, findWeekOffers, getOffers } from "./offers";
import {
  buildPlan, type BuiltPlan, findCandidates, findItems, NO_TASTE, placeItem, shippingOf, usableOffers, wantedSlots, weekStock,
} from "./planner";
import { addVersion, getPlans, insertProposal } from "./proposals";
import { getPlanningRules } from "./settings";
import type {
  CartProblem, DateString, MealTime, Offer, Picked, Plan, PlanMeal, PlanningRules, Preferences,
  SearchConditions, Shortage, Taste,
} from "./types";

// The suggestion in Plan. Every stored suggestion also has a row in chat_messages, which tells the current one and why
// meals are missing. That table also holds older conversations, which are kept but no longer shown.

const WEEKS_AHEAD = 4;
const BUDGET_STEP = 100;

// Find candidates ----------------------------------------------------------

/**
 * The first of the next 4 weeks that fills every wanted meal, or else the week that fills the most.
 * Plans are counted by building them, because stock and variety limits apply across the whole week.
 */
async function findWeek(
  prefs: Preferences, conditions: SearchConditions, now: Date, rules: PlanningRules, locale: Locale = DEFAULT_LOCALE,
): Promise<{ weekStart: DateString; offers: Offer[]; plan: BuiltPlan }> {
  const firstMonday = addDays(mondayOf(jstDate(now)), 7);
  const until = addDays(firstMonday, 7 * WEEKS_AHEAD);
  const offers = await findOffers(prefs, conditions, addDays(firstMonday, -7), until, now, locale);
  const weekAt = (i: number) => {
    const weekStart = addDays(firstMonday, 7 * i);
    const stock = weekStock(offers, weekStart);
    return { weekStart, offers: stock, plan: buildPlan(conditions, stock, weekStart, rules) };
  };

  let best = weekAt(0);
  for (let i = 1; i < WEEKS_AHEAD && best.plan.missing > 0; i++) {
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

/** How many meals are missing and why. The weekly suggestion never pushes a bigger budget */
function findShortage(
  source: Plan["source"],
  conditions: SearchConditions,
  offers: Offer[],
  weekStart: DateString,
  rules: PlanningRules,
  missing: number,
): Shortage | null {
  if (missing === 0) return null;
  const slots = wantedSlots(conditions, weekStart);
  const missingAt = (budget: number) => buildPlan({ ...conditions, budget }, offers, weekStart, rules).missing;
  const anyPrice = { ...conditions, budget: Infinity };
  const { bySlot } = findCandidates(anyPrice, usableOffers(anyPrice, offers), slots, rules);
  const unfillable = Math.min(missing, missingAt(Infinity));
  const overBudget = missing - unfillable;
  const noOffer = Math.min(unfillable, bySlot.filter((meals) => meals.length === 0).length);
  const noVariety = unfillable - noOffer;

  let raise: Shortage["raise"] = null;
  if (overBudget > 0 && source === "panel") {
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

/** The conditions for building a week from the saved preferences and the taps */
export function weeklyConditions(prefs: Preferences, { likes, avoids, levels, fat }: Taste = NO_TASTE): SearchConditions {
  return {
    mode: "plan",
    lunchDays: prefs.lunchDays,
    dinnerDays: prefs.dinnerDays,
    budget: prefs.mealBudget,
    kind: "any",
    goal: prefs.nutritionGoal,
    maxEffort: prefs.maxEffort,
    priorities: prefs.priorities,
    method: "any",
    freshMethod: prefs.freshMethod,
    taste: { likes, avoids, levels, fat },
  };
}

/** Makes the suggestion for the week, once */
export async function ensureWeeklySuggestion(
  userId: string, prefs: Preferences, now = new Date(), taste?: Taste,
): Promise<void> {
  if (!prefs.suggestionsEnabled) return;
  const conditions: SearchConditions = { ...weeklyConditions(prefs, taste), method: "registered" };
  const rules = await getPlanningRules();
  const { weekStart, offers, plan } = await findWeek(prefs, conditions, now, rules);
  const [made] = await db()`
    select from proposals
    where user_id = ${userId} and source = 'suggestion' and week_start = ${weekStart}::date limit 1`;
  if (made || plan.meals.length === 0) return;
  const shortage = findShortage("suggestion", conditions, offers, weekStart, rules, plan.missing);
  const excluded = prefs.excludedAllergens;
  await db().begin((tx) =>
    addProposal(tx, userId, now, { source: "suggestion", weekStart, conditions, plan, excluded, shortage }),
  );
}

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

/** A week for someone who has no suggestion yet. Stores nothing. null if nothing can be ordered */
export async function previewWeek(prefs: Preferences, locale: Locale, now = new Date(), taste?: Taste): Promise<Plan | null> {
  const conditions = weeklyConditions(prefs, taste);
  const { weekStart, plan: { meals, shipping, missing } } = await findWeek(prefs, conditions, now, await getPlanningRules(), locale);
  if (meals.length === 0) return null;
  return {
    proposalId: "", groupId: "preview", source: "suggestion", status: "proposed", weekStart, conditions, meals, shipping, missing,
    total: meals.reduce((sum, meal) => sum + meal.price, shipping), gone: 0, repriced: false, saved: false, notice: null,
  };
}

/** Everything that decides what fits, without the taps that only change the order */
const limitsOf = ({ taste, ...rest }: SearchConditions) => ({ ...rest, levels: taste?.levels ?? [] });
const menusOf = (meals: PlanMeal[]) => meals.flatMap((meal) => meal.dishes.map((d) => d.menuId)).sort();

/**
 * Builds the week again and updates the current suggestion. A saved one stays as it is, and the week becomes a new one.
 * With the same dishes nothing changes, so that the days chosen in the order review stay.
 * Returns the ID of the suggestion, or null if nothing fits. Then the suggestion no longer counts, because it does not fit either.
 */
export async function buildSuggestion(
  userId: string, prefs: Preferences, conditions: SearchConditions, now = new Date(),
): Promise<string | null> {
  const rules = await getPlanningRules();
  const [{ weekStart, offers, plan }, found] = await Promise.all([
    findWeek(prefs, conditions, now, rules), getCurrentSuggestion(userId, DEFAULT_LOCALE, now),
  ]);
  const latest = found?.plan;
  const current = latest?.saved ? null : latest ?? null;
  if (plan.meals.length === 0) {
    if (current) await db()`update proposals set status = 'superseded' where id = ${current.proposalId} and user_id = ${userId}`;
    return null;
  }
  const available = new Set(offers.map((o) => o.id));
  const same = latest && latest.gone === 0 && latest.weekStart === weekStart
    && isDeepStrictEqual(limitsOf(latest.conditions), limitsOf(conditions))
    && isDeepStrictEqual(menusOf(latest.meals), menusOf(plan.meals))
    && latest.meals.every((meal) => meal.dishes.every((d) => available.has(d.id)));
  if (same) {
    await db()`
      update proposals set conditions = conditions || ${db().json({ taste: conditions.taste ?? NO_TASTE })}
      where id = ${latest.proposalId} and user_id = ${userId}`;
    return latest.proposalId;
  }
  const shortage = findShortage("panel", conditions, offers, weekStart, rules, plan.missing);
  return db().begin((tx) =>
    storeSuggestion(tx, userId, now, current, { weekStart, conditions, plan, excluded: prefs.excludedAllergens, shortage }));
}

/**
 * Builds the current suggestion again after the settings changed, so that it follows them.
 * A saved suggestion stays. With a newly excluded allergen a new one is added next to it, because it cannot be ordered.
 */
export async function followPreferences(
  userId: string, prefs: Preferences, taste: Taste, change: Partial<Preferences>, now = new Date(),
): Promise<void> {
  const current = (await getCurrentSuggestion(userId, DEFAULT_LOCALE, now))?.plan;
  if (!current) return;
  const changed = Object.keys(change).filter((key) => key !== "suggestionsEnabled");
  const excluded = current.meals.some((meal) =>
    meal.dishes.some((d) => d.allergens.some((id) => prefs.excludedAllergens.includes(id))));

  if (!excluded && (current.saved || changed.length === 0)) return;
  await buildSuggestion(userId, prefs, weeklyConditions(prefs, taste), now);
}

/**
 * Puts an item in the current suggestion where it fits. Without a suggestion, builds a week around it.
 * taste must already hold the item as liked, so that it stays. Returns why it does not fit, or null when done.
 */
export async function addToCart(
  userId: string, prefs: Preferences, taste: Taste, item: Offer, now = new Date(),
): Promise<CartProblem | null> {
  const { menuId } = item;
  const rules = await getPlanningRules();
  const current = (await getCurrentSuggestion(userId, DEFAULT_LOCALE, now))?.plan ?? null;
  const conditions: SearchConditions = current ? { ...current.conditions, taste } : weeklyConditions(prefs, taste);
  if (item.allergens.some((id) => prefs.excludedAllergens.includes(id))) return "excluded";
  if (current?.meals.some((meal) => meal.dishes.some((d) => d.menuId === menuId))) return "already";

  const { weekStart, offers, plan } = current
    ? {
        weekStart: current.weekStart, plan: current,
        offers: weekStock(await findWeekOffers(prefs, conditions, current.weekStart, now, DEFAULT_LOCALE), current.weekStart),
      }
    : await findWeek(prefs, conditions, now, rules);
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
    const keep = taste.likes.filter((id) => id !== menuId && menusOf(meals).includes(id));
    const placed = placeItem(meals, slots, own, keep, candidates, { ...rules, budget: conditions.budget });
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

// Cards --------------------------------------------------------------------

export type CardDishes = {
  /** The first three are asked about first, the others if none of those is liked */
  dishes: Offer[];
  /** The dishes with the least and the most fat */
  fat: { light: Offer; rich: Offer } | null;
};

/** The dishes shown on the cards. They do not depend on the taps, so a card stays the same while it is answered */
export async function getCardDishes(
  prefs: Preferences, weekStart: DateString | null, locale: Locale, now = new Date(),
): Promise<CardDishes> {
  const week = weekStart ?? addDays(mondayOf(jstDate(now)), 7);
  const conditions: SearchConditions = { ...weeklyConditions(prefs), mode: "items" };
  const [offers, rules] = await Promise.all([findWeekOffers(prefs, conditions, week, now, locale), getPlanningRules()]);
  const found = findItems(conditions, weekStock(offers, week), week, rules).filter((o) => o.role === "set" || o.role === "main");
  // One of each kind in turn, so that the first three differ
  const byKind = [...Map.groupBy(found, (o) => o.kind).values()];
  const dishes = found.flatMap((_, i) => byKind.flatMap((list) => list[i] ?? [])).slice(0, 6);
  const [light, rich] = [found.toSorted((a, b) => a.fat - b.fat)[0], found.toSorted((a, b) => b.fat - a.fat)[0]];
  return { dishes, fat: light && rich && light.fat < rich.fat ? { light, rich } : null };
}

/** Names of dishes on the menu, by menu ID */
export async function getMenuNames(menuIds: string[], locale: Locale): Promise<Record<string, string>> {
  if (menuIds.length === 0) return {};
  const rows = await db()<{ id: string; name: string }[]>`
    select id, coalesce(name_translations ->> ${locale}::text, name) as name from menus where id = any(${menuIds}::uuid[])`;
  return Object.fromEntries(rows.map(({ id, name }) => [id, name]));
}
