import "server-only";
import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { addDays, jstDate, mondayOf } from "./dates";
import { db } from "./db";
import { DEFAULT_LOCALE, type Locale } from "./i18n/locales";
import { findOffers, findWeekOffers, getOffers } from "./offers";
import { EFFORTS } from "./options";
import {
  buildPlan, type BuiltPlan, canEat, findCandidates, findItems, wantedSlots, weekStock,
} from "./planner";
import { getPlans, insertProposal } from "./proposals";
import { getPlanningRules } from "./settings";
import type {
  ChatEntry, DateString, ItemsHint, Loosening, MealTime, Offer, PanelConditions, Picked, Plan, PlanMeal, PlanningRules,
  Preferences, SearchConditions, Shortage,
} from "./types";

const WEEKS_AHEAD = 4;
const BUDGET_STEP = 100;

// Read ---------------------------------------------------------------------

// One message to store. Only messages the user wrote have text. excluded holds allergen IDs
type NewMessage =
  | { kind: "text"; body: string }
  | { kind: "request"; payload: { conditions: PanelConditions } }
  | { kind: "guide" }
  | {
      kind: "proposal";
      payload: { groupId: string; picked: Picked; excluded: string[]; shortage: Shortage | null };
    }
  | {
      kind: "items";
      payload: {
        conditions: PanelConditions; weekStart: DateString; offerIds: string[]; excluded: string[];
      };
    }
  | { kind: "no-result"; payload: { hint: Shortage | ItemsHint; excluded: string[] } };
type MessageRow = { id: string; createdAt: Date } & NewMessage;

// Meals past their deadline are returned too, as a record of the chat. orderDeadline decides whether they can be ordered
export async function getChat(userId: string, locale: Locale): Promise<ChatEntry[]> {
  const sql = db();
  const messages = await sql<MessageRow[]>`
    select id, kind, body, payload, created_at
    from chat_messages where user_id = ${userId} order by id`;

  const groupIds = messages.flatMap((m) => (m.kind === "proposal" ? [m.payload.groupId] : []));
  const offerIds = messages.flatMap((m) => (m.kind === "items" ? m.payload.offerIds : []));
  const [plans, offers] = await Promise.all([
    getPlans(userId, groupIds, locale), getOffers([...new Set(offerIds)], locale),
  ]);

  const allergens = await sql<{ id: string; name: string }[]>`
    select id, coalesce(name_translations ->> ${locale}::text, name) as name
    from allergens order by sort`;
  const allergenNames = (ids: string[]) =>
    allergens.filter(({ id }) => ids.includes(id)).map(({ name }) => name);

  const offerById = new Map(offers.map((o) => [o.id, o]));
  const planByGroup = new Map(plans.map((plan) => [plan.groupId, plan]));

  return messages.flatMap((m): ChatEntry[] => {
    const base = { id: m.id, createdAt: m.createdAt };
    switch (m.kind) {
      case "text":
        return [{ ...base, role: "user", kind: m.kind, body: m.body }];
      case "request":
        return [{ ...base, role: "user", kind: m.kind, conditions: m.payload.conditions }];
      case "guide":
        return [{ ...base, role: "system", kind: m.kind }];
      case "proposal": {
        const { groupId, picked, shortage } = m.payload;
        const plan = planByGroup.get(groupId);
        const excluded = allergenNames(m.payload.excluded);
        return plan ? [{ ...base, role: "system", kind: m.kind, plan, picked, excluded, shortage }] : [];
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
        return [{
          ...base, role: "system", kind: m.kind, hint: m.payload.hint, excluded: allergenNames(m.payload.excluded),
        }];
    }
  });
}

// Find candidates ----------------------------------------------------------

/**
 * The first of the next 4 weeks that fills every wanted meal, or else the week that fills the most.
 * Plans are counted by building them, because budget, stock and variety limits apply across the whole week.
 */
async function findWeek(
  prefs: Preferences,
  conditions: SearchConditions,
  now: Date,
  rules: PlanningRules,
): Promise<{ weekStart: DateString; offers: Offer[] }> {
  const firstMonday = addDays(mondayOf(jstDate(now)), 7);
  const until = addDays(firstMonday, 7 * WEEKS_AHEAD);
  const offers = await findOffers(prefs, conditions, addDays(firstMonday, -7), until, now, DEFAULT_LOCALE);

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
  const { bySlot } = findCandidates(conditions, offers, slots, rules);

  // With enough budget for the priciest meal and delivery every time, more money changes nothing
  const priciest = Math.max(0, ...bySlot.flat().map((m) => m.price + m.dishes.reduce((sum, d) => sum + d.shippingFee, 0)));
  const maxSteps = Math.max(0, Math.ceil((priciest * slots.length - conditions.budget) / BUDGET_STEP));
  const unfillable = Math.min(missing, missingAt(conditions.budget + maxSteps * BUDGET_STEP));
  const overBudget = missing - unfillable;
  const noOffer = bySlot.filter((meals) => meals.length === 0).length;
  const noVariety = unfillable - noOffer;

  let extraBudget: number | null = null;
  if (overBudget > 0 && source === "panel") {
    let [low, high] = [0, maxSteps];
    while (high - low > 1) {
      const middle = Math.floor((low + high) / 2);
      if (missingAt(conditions.budget + middle * BUDGET_STEP) <= unfillable) high = middle;
      else low = middle;
    }
    extraBudget = high * BUDGET_STEP;
  }
  return { missing, budget: conditions.budget, overBudget, extraBudget, noOffer, noVariety, maxProviders: rules.maxProviders };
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

/** Stores a proposal and its chat message. Does nothing if the week already has a suggestion */
async function addProposal(
  tx: TransactionSql,
  userId: string,
  now: Date,
  proposal: Pick<Plan, "source" | "weekStart" | "conditions"> & {
    plan: BuiltPlan;
    excluded: string[];
    shortage: Shortage | null;
  },
): Promise<void> {
  const { source, weekStart, conditions, plan, excluded, shortage } = proposal;
  const groupId = randomUUID();
  const { meals, shipping } = plan;
  const created = await insertProposal(tx, userId, now, {
    groupId, version: 1, source, weekStart, conditions, meals, shipping, savedAt: null,
  });
  if (!created) return;
  await addMessage(tx, userId, now, {
    kind: "proposal",
    payload: { groupId, picked: pickedFrom(meals), excluded, shortage },
  });
}

/** The conditions for building a week from the saved preferences */
export function weeklyConditions(prefs: Preferences): PanelConditions {
  return {
    mode: "plan",
    lunchDays: prefs.lunchDays,
    dinnerDays: prefs.dinnerDays,
    budget: prefs.weeklyBudget,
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

/** Searches with the panel conditions and adds the result as a new card. Leaves earlier proposals and preferences alone */
export async function searchByPanel(
  userId: string,
  prefs: Preferences,
  panel: PanelConditions,
  now = new Date(),
): Promise<void> {
  const conditions: SearchConditions = { ...panel, freshMethod: prefs.freshMethod };
  const rules = await getPlanningRules();
  const { weekStart, offers } = await findWeek(prefs, conditions, now, rules);
  const excluded = prefs.excludedAllergens;
  const plan = panel.mode === "plan" ? buildPlan(conditions, offers, weekStart, rules) : null;
  const items = plan ? [] : findItems(panel, offers, weekStart, rules);
  let shortage = plan && findShortage("panel", conditions, offers, weekStart, rules, plan.missing);
  if (shortage) {
    const { missing } = shortage;
    const loosenings = await findLoosenings(prefs, conditions, weekStart, now, (looser, found) =>
      missing - buildPlan(looser, found, weekStart, rules).missing);
    shortage = { ...shortage, loosenings };
  }
  const hint = shortage ?? (items.length > 0 ? null : await findHint(prefs, conditions, offers, weekStart, now, rules));

  await db().begin(async (tx) => {
    await addMessage(tx, userId, now, { kind: "request", payload: { conditions: panel } });
    if (plan && plan.meals.length > 0) {
      await addProposal(tx, userId, now, { source: "panel", weekStart, conditions, plan, excluded, shortage });
    } else if (items.length > 0) {
      const offerIds = items.map((o) => o.id);
      await addMessage(tx, userId, now, {
        kind: "items", payload: { conditions: panel, weekStart, offerIds, excluded },
      });
    } else if (hint) {
      await addMessage(tx, userId, now, { kind: "no-result", payload: { hint, excluded } });
    }
  });
}

/** Stores the text and points to the panel. Reading the text with generative AI comes later */
export async function sendText(userId: string, text: string): Promise<void> {
  const now = new Date();
  await db().begin(async (tx) => {
    await addMessage(tx, userId, now, { kind: "text", body: text });
    await addMessage(tx, userId, now, { kind: "guide" });
  });
}
