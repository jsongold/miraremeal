import "server-only";
import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { fromStored, type Stored, toStored } from "./budget";
import { addDays, jstDate, mondayOf } from "./dates";
import { db } from "./db";
import { DEFAULT_LOCALE, type Locale } from "./i18n/locales";
import { findOffers, findWeekOffers, getOffers } from "./offers";
import { applyWeek, EFFORTS } from "./options";
import {
  buildPlan, type BuiltPlan, canEat, diffPlans, findCandidates, findItems, placeItem, shippingOf, wantedSlots, weekStock,
} from "./planner";
import { addVersion, getPlans, insertProposal, type ReviseFailure, tunePlan } from "./proposals";
import { getPanelSettings, getPlanningRules } from "./settings";
import type {
  CartProblem, ChatEntry, DateString, ItemsHint, Loosening, MealSlot, MealTime, Offer, PanelConditions, Picked, Plan,
  PlanDiff, PlanMeal, PlanningRules, Preferences, Priority, QuickWeek, SearchConditions, Shortage,
} from "./types";

const WEEKS_AHEAD = 4;
const BUDGET_STEP = 100;

// Read ---------------------------------------------------------------------

// One message to store. Only messages the user wrote have text. excluded holds allergen IDs, menuId and leftOut menu IDs.
// A request is any hint the user tapped: panel conditions, an adjustment, or an item put in the cart
type NewMessage =
  | { kind: "text"; body: string }
  | { kind: "request"; payload: { conditions: Stored<PanelConditions>; week?: QuickWeek } | { tune: Priority } | { menuId: string } }
  | { kind: "guide" }
  | {
      kind: "proposal";
      payload: {
        groupId: string; picked: Picked; excluded: string[]; shortage: Shortage | null;
        change?: PlanDiff; placed?: MealSlot & { menuId: string }; leftOut?: string[];
      };
    }
  | {
      kind: "items";
      payload: {
        conditions: PanelConditions; weekStart: DateString; offerIds: string[]; excluded: string[];
      };
    }
  | {
      kind: "no-result";
      payload: { hint: Shortage | ItemsHint; excluded: string[] } | { tune: Priority } | { menuId: string; problem: CartProblem };
    };
type MessageRow = { id: string; createdAt: Date } & NewMessage;

// Meals past their deadline are returned too, as a record of the chat. orderDeadline decides whether they can be ordered
export async function getChat(userId: string, locale: Locale): Promise<ChatEntry[]> {
  const sql = db();
  const messages = await sql<MessageRow[]>`
    select id, kind, body, payload, created_at
    from chat_messages where user_id = ${userId} order by id`;

  const groupIds = messages.flatMap((m) => (m.kind === "proposal" ? [m.payload.groupId] : []));
  const offerIds = messages.flatMap((m) => (m.kind === "items" ? m.payload.offerIds : []));
  const [{ budgets }, plans, offers] = await Promise.all([
    getPanelSettings(),
    getPlans(userId, groupIds, locale), getOffers([...new Set(offerIds)], locale),
  ]);

  const allergens = await sql<{ id: string; name: string }[]>`
    select id, coalesce(name_translations ->> ${locale}::text, name) as name
    from allergens order by sort`;
  const allergenNames = (ids: string[]) =>
    allergens.filter(({ id }) => ids.includes(id)).map(({ name }) => name);

  const offerById = new Map(offers.map((o) => [o.id, o]));
  const planByGroup = new Map(plans.map((plan) => [plan.groupId, plan]));
  const lastOfGroup = new Map(messages.flatMap((m) => (m.kind === "proposal" ? [[m.payload.groupId, m.id]] : [])));

  const menuIds = messages.flatMap((m) => [
    ...("payload" in m && "menuId" in m.payload ? [m.payload.menuId] : []),
    ...(m.kind === "proposal" ? [...(m.payload.placed ? [m.payload.placed.menuId] : []), ...(m.payload.leftOut ?? [])] : []),
  ]);
  const menus = menuIds.length === 0 ? [] : await sql<{ id: string; name: string }[]>`
    select id, coalesce(name_translations ->> ${locale}::text, name) as name
    from menus where id = any(${[...new Set(menuIds)]}::uuid[])`;
  const menuName = new Map(menus.map(({ id, name }) => [id, name]));
  const nameOf = (menuId: string) => menuName.get(menuId) ?? "";

  return messages.flatMap((m): ChatEntry[] => {
    const base = { id: m.id, createdAt: m.createdAt };
    switch (m.kind) {
      case "text":
        return [{ ...base, role: "user", kind: m.kind, body: m.body }];
      case "request":
        if ("tune" in m.payload) return [{ ...base, role: "user", kind: "tune", by: m.payload.tune }];
        if ("menuId" in m.payload) return [{ ...base, role: "user", kind: "cart", name: nameOf(m.payload.menuId) }];
        return [{ ...base, role: "user", kind: m.kind, conditions: fromStored(m.payload.conditions, budgets.plan), week: m.payload.week ?? null }];
      case "guide":
        return [{ ...base, role: "system", kind: m.kind }];
      case "proposal": {
        const { groupId, picked, shortage, change = null, placed, leftOut = [] } = m.payload;
        const plan = planByGroup.get(groupId);
        const excluded = allergenNames(m.payload.excluded);
        return plan ? [{
          ...base, role: "system", kind: m.kind, plan, picked, excluded, shortage, change,
          latest: lastOfGroup.get(groupId) === m.id,
          placed: placed ? { date: placed.date, mealTime: placed.mealTime, name: nameOf(placed.menuId) } : null,
          leftOut: leftOut.map(nameOf),
        }] : [];
      }
      case "items": {
        const { conditions, weekStart, offerIds } = m.payload;
        const found = offerIds.flatMap((id) => offerById.get(id) ?? []);
        return [{
          ...base,
          role: "system",
          kind: m.kind,
          results: { conditions, weekStart, offers: found },
          count: offerIds.length,
          excluded: allergenNames(m.payload.excluded),
        }];
      }
      case "no-result":
        if ("tune" in m.payload) return [{ ...base, role: "system", kind: "not-tuned" }];
        if ("menuId" in m.payload) {
          return [{ ...base, role: "system", kind: "not-placed", name: nameOf(m.payload.menuId), problem: m.payload.problem }];
        }
        return [{
          ...base, role: "system", kind: m.kind, hint: m.payload.hint, excluded: allergenNames(m.payload.excluded),
        }];
    }
  });
}

// Find candidates ----------------------------------------------------------

/**
 * The first of the next 4 weeks that fills every wanted meal, or else the week that fills the most.
 * Plans are counted by building them, because stock and variety limits apply across the whole week.
 */
async function findWeek(
  prefs: Preferences,
  conditions: SearchConditions,
  now: Date,
  rules: PlanningRules,
  locale: Locale = DEFAULT_LOCALE,
): Promise<{ weekStart: DateString; offers: Offer[] }> {
  const firstMonday = addDays(mondayOf(jstDate(now)), 7);
  const until = addDays(firstMonday, 7 * WEEKS_AHEAD);
  const offers = await findOffers(prefs, conditions, addDays(firstMonday, -7), until, now, locale);

  let best = { weekStart: firstMonday, offers: weekStock(offers, firstMonday), filled: 0 };
  for (let i = 0; i < WEEKS_AHEAD; i++) {
    const weekStart = addDays(firstMonday, 7 * i);
    const stock = weekStock(offers, weekStart);
    const slots = wantedSlots(conditions, weekStart);
    const filled = conditions.mode === "items"
      ? slots.filter((slot) => stock.some((offer) => canEat(offer, slot))).length
      : slots.length - buildPlan(conditions, stock, weekStart, rules).missing;
    if (filled > best.filled) best = { weekStart, offers: stock, filled };
    if (best.filled === slots.length) break;
  }
  return best;
}

// Build the result ---------------------------------------------------------

function pickedFrom(meals: Pick<PlanMeal, "mealTime">[]): Picked {
  const times = (["lunch", "dinner"] satisfies MealTime[]).filter((time) => meals.some((m) => m.mealTime === time));
  return { count: meals.length, meals: times };
}

/** How many meals are missing and why. Only panel searches suggest what to loosen (suggestions never push a bigger budget) */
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
  const { bySlot } = findCandidates({ ...conditions, budget: Infinity }, offers, slots, rules);
  const unfillable = Math.min(missing, missingAt(Infinity));
  const overBudget = missing - unfillable;
  const noOffer = bySlot.filter((meals) => meals.length === 0).length;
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

/** Loosens the effort limit and the receiving method one at a time and counts the gain. Never loosens allergens or budget */
async function findLoosenings(
  prefs: Preferences,
  conditions: SearchConditions,
  weekStart: DateString,
  now: Date,
  countGain: (looser: SearchConditions, offers: Offer[]) => number,
): Promise<Loosening[]> {
  const gain = async (change: Partial<SearchConditions>) => {
    const looser = { ...conditions, ...change };
    const found = await findWeekOffers(prefs, looser, weekStart, now, DEFAULT_LOCALE);
    return countGain(looser, weekStock(found, weekStart));
  };
  const found: Loosening[] = [];
  for (const effort of EFFORTS.slice(EFFORTS.indexOf(conditions.maxEffort) + 1)) {
    const count = await gain({ maxEffort: effort });
    if (count <= 0) continue;
    found.push({ type: "effort", effort, count });
    break;
  }
  if (conditions.method === "pickup" || conditions.method === "delivery") {
    const count = await gain({ method: "any" });
    if (count > 0) found.push({ type: "method", count });
  }
  return found;
}

/** When no item matches, finds the single change that would find some */
async function findHint(
  prefs: Preferences,
  conditions: SearchConditions,
  offers: Offer[],
  weekStart: DateString,
  now: Date,
  rules: PlanningRules,
): Promise<ItemsHint> {
  const find = (c: SearchConditions, from = offers) => findItems(c, from, weekStart, rules);
  const prices = find({ ...conditions, budget: Infinity }).map((o) => o.price);
  if (prices.length > 0) return { type: "budget", price: Math.min(...prices) };
  const [loosening] = await findLoosenings(prefs, conditions, weekStart, now, (c, found) => find(c, found).length);
  if (loosening) return loosening;
  const count = find({ ...conditions, kind: "any" }).length;
  return count > 0 ? { type: "kind", count } : { type: "none" };
}

/** Puts the items from the cart into a newly built week. leftOut are those that no longer fit */
function withCart(
  built: BuiltPlan, cart: string[], conditions: SearchConditions, offers: Offer[], weekStart: DateString, rules: PlanningRules,
): BuiltPlan & { leftOut: string[] } {
  if (cart.length === 0) return { ...built, leftOut: [] };
  const slots = wantedSlots(conditions, weekStart);
  const candidates = findCandidates(conditions, offers, slots, rules);
  let { meals } = built;
  const kept: string[] = [];
  for (const menuId of cart) {
    if (!meals.some((meal) => meal.dishes.some((d) => d.menuId === menuId))) {
      const own = offers.filter((o) => o.menuId === menuId);
      const placed = placeItem(meals, slots, own, kept, candidates, { ...rules, budget: conditions.budget });
      if (typeof placed === "string") continue;
      ({ meals } = placed);
    }
    kept.push(menuId);
  }
  return {
    meals, shipping: shippingOf(meals), missing: slots.length - meals.length,
    leftOut: cart.filter((id) => !kept.includes(id)),
  };
}

// Write --------------------------------------------------------------------

async function addMessage(
  tx: TransactionSql,
  userId: string,
  now: Date,
  message: NewMessage,
): Promise<void> {
  const body = message.kind === "text" ? message.body : null;
  const payload = "payload" in message ? message.payload : {};
  await tx`
    insert into chat_messages (user_id, kind, body, payload, created_at)
    values (${userId}, ${message.kind}, ${body}, ${tx.json(payload)}, ${now})`;
}

type Suggested = Pick<Plan, "source" | "weekStart" | "conditions"> & {
  plan: { meals: PlanMeal[]; shipping: number };
  excluded: string[];
  shortage: Shortage | null;
  placed?: MealSlot & { menuId: string };
  leftOut?: string[];
};

/** Stores a proposal and its chat message, and returns its ID. Returns null and does nothing if the week already has a suggestion */
async function addProposal(
  tx: TransactionSql,
  userId: string,
  now: Date,
  proposal: Suggested,
): Promise<string | null> {
  const { source, weekStart, conditions, plan, ...reply } = proposal;
  const groupId = randomUUID();
  const { meals, shipping } = plan;
  const created = await insertProposal(tx, userId, now, {
    groupId, version: 1, source, weekStart, conditions, meals, shipping, savedAt: null,
  });
  if (!created) return null;
  await addMessage(tx, userId, now, {
    kind: "proposal",
    payload: { groupId, picked: pickedFrom(meals), ...reply },
  });
  return created;
}

/** The conditions for building a week from the saved preferences */
export function weeklyConditions(prefs: Preferences): PanelConditions {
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
  };
}

/** Makes the suggestion for the week, once */
export async function ensureWeeklySuggestion(
  userId: string,
  prefs: Preferences,
  now = new Date(),
): Promise<void> {
  if (!prefs.suggestionsEnabled) return;
  const conditions: SearchConditions = {
    ...weeklyConditions(prefs), method: "registered", freshMethod: prefs.freshMethod,
  };
  const rules = await getPlanningRules();
  const { weekStart, offers } = await findWeek(prefs, conditions, now, rules);
  const [made] = await db()`
    select from proposals
    where user_id = ${userId} and source = 'suggestion' and week_start = ${weekStart}::date limit 1`;
  if (made) return;
  const plan = buildPlan(conditions, offers, weekStart, rules);
  if (plan.meals.length === 0) return;
  const shortage = findShortage("suggestion", conditions, offers, weekStart, rules, plan.missing);
  const excluded = prefs.excludedAllergens;
  await db().begin((tx) =>
    addProposal(tx, userId, now, { source: "suggestion", weekStart, conditions, plan, excluded, shortage }),
  );
}

/** The one suggestion that hints update: the last in the chat that can still be changed */
async function getCurrentSuggestion(userId: string, now: Date): Promise<Plan | null> {
  const [row] = await db()<{ groupId: string }[]>`
    select p.group_id from chat_messages c
    join proposals p on p.user_id = c.user_id and p.group_id = (c.payload ->> 'groupId')::uuid
    where c.user_id = ${userId} and c.kind = 'proposal' and p.status = 'proposed'
      and p.week_start >= ${mondayOf(jstDate(now))}::date
    order by c.id desc limit 1`;
  const [plan] = row ? await getPlans(userId, [row.groupId], DEFAULT_LOCALE) : [];
  return plan ?? null;
}

/** Items the user put in the cart that are still in the plan. Items they removed stay removed */
async function getCartMenus(userId: string, plan: Plan): Promise<string[]> {
  const inPlan = plan.meals.flatMap((meal) => meal.dishes.map((d) => d.menuId));
  const rows = await db()<{ menuId: string }[]>`
    select distinct payload ->> 'menuId' as menu_id from chat_messages
    where user_id = ${userId} and kind = 'request' and payload ->> 'menuId' = any(${inPlan}::text[])`;
  return rows.map((row) => row.menuId).sort();
}

/** The conditions of the last search, or the preferences if there is none. An item search has a price per item, so use the saved budget */
async function getLastConditions(userId: string, prefs: Preferences): Promise<PanelConditions> {
  const [row] = await db()<{ conditions: Stored<PanelConditions> }[]>`
    select payload -> 'conditions' as conditions from chat_messages
    where user_id = ${userId} and kind = 'request' and payload -> 'conditions' is not null
    order by id desc limit 1`;
  if (!row) return weeklyConditions(prefs);
  const conditions = fromStored(row.conditions, (await getPanelSettings()).budgets.plan);
  return conditions.mode === "plan" ? conditions : { ...conditions, mode: "plan", budget: prefs.mealBudget };
}

/** A week from the preferences for someone who has no suggestion yet. Stores nothing. null if nothing can be ordered */
export async function previewWeek(prefs: Preferences, locale: Locale, now = new Date()): Promise<Plan | null> {
  const conditions: SearchConditions = { ...weeklyConditions(prefs), freshMethod: prefs.freshMethod };
  const rules = await getPlanningRules();
  const { weekStart, offers } = await findWeek(prefs, conditions, now, rules, locale);
  const { meals, shipping, missing } = buildPlan(conditions, offers, weekStart, rules);
  if (meals.length === 0) return null;
  return {
    proposalId: "", groupId: "preview", source: "suggestion", status: "proposed", weekStart, conditions, meals, shipping, missing,
    total: meals.reduce((sum, meal) => sum + meal.price, shipping), gone: 0, repriced: false, saved: false, notice: null,
  };
}

/**
 * Builds the current suggestion again after the preferences changed, so that it follows them.
 * A saved suggestion stays. With a newly excluded allergen a new one is added next to it, because it cannot be ordered.
 */
export async function followPreferences(
  userId: string, prefs: Preferences, change: Partial<Preferences>, now = new Date(),
): Promise<void> {
  const current = await getCurrentSuggestion(userId, now);
  if (!current) return;
  const wanted: Partial<PanelConditions> = {
    ...(change.lunchDays && { lunchDays: prefs.lunchDays }),
    ...(change.dinnerDays && { dinnerDays: prefs.dinnerDays }),
    ...(change.mealBudget && { budget: prefs.mealBudget }),
    ...(change.maxEffort && { maxEffort: prefs.maxEffort }),
    ...(change.priorities && { priorities: prefs.priorities }),
    ...(change.nutritionGoal && { goal: prefs.nutritionGoal }),
  };
  const excluded = current.meals.some((meal) =>
    meal.dishes.some((d) => d.allergens.some((id) => prefs.excludedAllergens.includes(id))));
  const follows = Object.keys(wanted).length > 0 || Boolean(change.freshMethod ?? change.areaId);
  if (!excluded && (current.saved || !follows)) return;
  await searchByPanel(userId, prefs, { ...current.conditions, ...wanted }, now);
}

/** One tap for a kind of week. Everything the tap does not say comes from the last conditions */
export async function searchWeek(userId: string, prefs: Preferences, week: QuickWeek, now = new Date()): Promise<void> {
  await searchByPanel(userId, prefs, applyWeek(await getLastConditions(userId, prefs), week), now, week);
}

/** Makes the suggestion cheaper, better or less work, and logs the tap and the result */
export async function tuneSuggestion(
  userId: string, prefs: Preferences, proposalId: string, by: Priority, now = new Date(),
): Promise<ReviseFailure | null> {
  return tunePlan(userId, prefs, proposalId, by, now, async (tx, plan, change) => {
    await addMessage(tx, userId, now, { kind: "request", payload: { tune: by } });
    if (!change) return addMessage(tx, userId, now, { kind: "no-result", payload: { tune: by } });
    const { priceDiff, minutesDiff } = change;
    await addMessage(tx, userId, now, {
      kind: "proposal",
      payload: {
        groupId: plan.groupId, picked: pickedFrom(plan.meals), excluded: [], shortage: null,
        change: { count: 1, priceDiff, minutesDiff },
      },
    });
  });
}

/**
 * Puts an item in the current suggestion where it fits, or says why not. Without a suggestion, builds a week around it.
 * Returns false if there is no such item.
 */
export async function addToCart(userId: string, prefs: Preferences, offerId: string, now = new Date()): Promise<boolean> {
  const [item] = await getOffers([offerId], DEFAULT_LOCALE);
  if (!item) return false;
  const { menuId } = item;
  const rules = await getPlanningRules();
  const current = await getCurrentSuggestion(userId, now);
  const conditions: SearchConditions = current?.conditions
    ?? { ...(await getLastConditions(userId, prefs)), freshMethod: prefs.freshMethod };
  const { weekStart, offers } = current
    ? {
        weekStart: current.weekStart,
        offers: weekStock(await findWeekOffers(prefs, conditions, current.weekStart, now, DEFAULT_LOCALE), current.weekStart),
      }
    : await findWeek(prefs, conditions, now, rules);

  const place = async (): Promise<{ meals: PlanMeal[]; slot: MealSlot } | CartProblem> => {
    if (item.allergens.some((id) => prefs.excludedAllergens.includes(id))) return "excluded";
    const meals = current?.meals ?? buildPlan(conditions, offers, weekStart, rules).meals;
    const found = meals.find((meal) => meal.dishes.some((d) => d.menuId === menuId));
    if (found) return current ? "already" : { meals, slot: found };
    const own = offers.filter((o) => o.menuId === menuId);
    if (own.length === 0) {
      if (item.orderDeadline <= now || item.remaining <= 0) return "unavailable";
      const any = { maxEffort: "cook", method: "any", freshMethod: conditions.freshMethod } as const;
      const loose = weekStock(await findWeekOffers(prefs, any, weekStart, now, DEFAULT_LOCALE), weekStart);
      return loose.some((o) => o.menuId === menuId) ? "conditions" : "week";
    }
    const slots = wantedSlots(conditions, weekStart);
    const keep = current ? await getCartMenus(userId, current) : [];
    const candidates = findCandidates(conditions, offers, slots, rules);
    return placeItem(meals, slots, own, keep, candidates, { ...rules, budget: conditions.budget });
  };
  const result = await place();

  await db().begin(async (tx) => {
    await addMessage(tx, userId, now, { kind: "request", payload: { menuId } });
    if (typeof result === "string") {
      return addMessage(tx, userId, now, { kind: "no-result", payload: { menuId, problem: result } });
    }
    const { meals, slot: { date, mealTime } } = result;
    await storeSuggestion(tx, userId, now, current, {
      weekStart, conditions, plan: { meals, shipping: shippingOf(meals) }, excluded: [], shortage: null,
      placed: { menuId, date, mealTime },
    });
  });
  return true;
}

/** Updates the current suggestion with a new version, or adds one if there is none, and says what changed */
async function storeSuggestion(
  tx: TransactionSql, userId: string, now: Date, current: Plan | null, next: Omit<Suggested, "source">,
): Promise<string> {
  if (!current) return (await addProposal(tx, userId, now, { source: "panel", ...next }))!;
  const { weekStart, conditions, plan: { meals, shipping }, ...reply } = next;
  const { groupId, proposalId } = current;
  const created = await addVersion(tx, userId, now, proposalId, {
    groupId, source: "panel", weekStart, conditions, meals, shipping,
  });
  if (!created) throw new Error("The suggestion changed while it was being updated");
  await addMessage(tx, userId, now, {
    kind: "proposal", payload: { groupId, picked: pickedFrom(meals), ...reply, change: diffPlans(current, next.plan) },
  });
  return created;
}

/**
 * Searches with the panel conditions. A plan updates the current suggestion, keeping what the user put in the cart.
 * A saved suggestion stays as it is, and the plan becomes a new one. Leaves the preferences alone.
 * Returns the ID of the stored proposal, if any.
 */
export async function searchByPanel(
  userId: string,
  prefs: Preferences,
  panel: PanelConditions,
  now = new Date(),
  week?: QuickWeek,
): Promise<string | null> {
  const conditions: SearchConditions = { ...panel, freshMethod: prefs.freshMethod };
  const rules = await getPlanningRules();
  const { weekStart, offers } = await findWeek(prefs, conditions, now, rules);
  const excluded = prefs.excludedAllergens;
  const latest = panel.mode === "plan" ? await getCurrentSuggestion(userId, now) : null;
  const current = latest?.saved ? null : latest;
  const cart = current ? await getCartMenus(userId, current) : [];
  const plan = panel.mode === "plan" ? withCart(buildPlan(conditions, offers, weekStart, rules), cart, conditions, offers, weekStart, rules) : null;
  const items = plan ? [] : findItems(panel, offers, weekStart, rules);
  let shortage = plan && findShortage("panel", conditions, offers, weekStart, rules, plan.missing);
  if (shortage) {
    const { missing } = shortage;
    const loosenings = await findLoosenings(prefs, conditions, weekStart, now, (looser, found) =>
      missing - buildPlan(looser, found, weekStart, rules).missing);
    shortage = { ...shortage, loosenings };
  }
  const hint = shortage ?? (items.length > 0 ? null : await findHint(prefs, conditions, offers, weekStart, now, rules));

  return db().begin(async (tx) => {
    await addMessage(tx, userId, now, { kind: "request", payload: { conditions: toStored(panel), ...(week && { week }) } });
    if (plan && plan.meals.length > 0) {
      return storeSuggestion(tx, userId, now, current, { weekStart, conditions, plan, excluded, shortage, leftOut: plan.leftOut });
    }
    if (items.length > 0) {
      const offerIds = items.map((o) => o.id);
      await addMessage(tx, userId, now, {
        kind: "items", payload: { conditions: panel, weekStart, offerIds, excluded },
      });
    } else if (hint) {
      await addMessage(tx, userId, now, { kind: "no-result", payload: { hint, excluded } });
    }
    return null;
  });
}

/**
 * Stores the text and says that it is not read yet.
 * An agent that reads text plugs in here: turn the text into conditions or an item, then call searchByPanel or addToCart
 * in place of the guide.
 */
export async function sendText(userId: string, text: string): Promise<void> {
  const now = new Date();
  await db().begin(async (tx) => {
    await addMessage(tx, userId, now, { kind: "text", body: text });
    await addMessage(tx, userId, now, { kind: "guide" });
  });
}
