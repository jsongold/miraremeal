import "server-only";
import type { TransactionSql } from "postgres";
import { fromStored, type Stored, toStored } from "./budget";
import { jstDate, mondayOf } from "./dates";
import { db } from "./db";
import type { Locale } from "./i18n/locales";
import { DEFAULT_LOCALE } from "./i18n/locales";
import { findWeekOffers, getOffers, listLevels } from "./offers";
import {
  canEat, checkChange, findCandidates, isMeal, mealMinutes, mealPrice, sameSlot, shippingOf, tuneWeek, usableOffers, wantedSlots,
  weekStock, withDish, type Violation,
} from "./planner";
import { getPanelSettings, getPlanningRules } from "./settings";
import type {
  LevelOption, Meal, MealSlot, Offer, Plan, PlanChange, PlanMeal, PlanNotice, PlanningRules, Preferences, Priority, SearchConditions,
} from "./types";

// Meal plan proposals. Every change makes a new version, and old versions can no longer change.

/** How many plans to offer as places to put an item */
const MAX_PLACEMENT_PLANS = 3;

// Read ---------------------------------------------------------------------

type ProposalRow = Omit<Plan, "conditions" | "meals" | "total" | "missing" | "gone" | "repriced" | "notice"> & {
  conditions: Stored<SearchConditions>;
};
type LineRow = MealSlot & Pick<PlanMeal, "price" | "score" | "reason"> & { proposalId: string; offerId: string };
type EventRow = { proposalId: string; action: PlanNotice["action"]; result: { offerId?: string } };

/** Returns only the latest version of the user's own proposals */
export async function getPlans(userId: string, groupIds: string[], locale: Locale): Promise<Plan[]> {
  const sql = db();
  const proposals = await sql<ProposalRow[]>`
    select distinct on (group_id) group_id, id as proposal_id, source, status,
      week_start::text as week_start, conditions, shipping, saved_at is not null as saved
    from proposals where user_id = ${userId} and group_id = any(${groupIds}::uuid[])
    order by group_id, version desc`;
  const ids = proposals.map((p) => p.proposalId);
  const [{ budgets }, lines, events] = await Promise.all([
    getPanelSettings(),
    sql<LineRow[]>`
      select proposal_id, offer_id, eat_date::text as date, meal_time, price, score::float8 as score, reason
      from proposal_lines where proposal_id = any(${ids}::uuid[])
      order by eat_date, meal_time = 'dinner', position`,
    sql<EventRow[]>`
      select distinct on (proposal_id) proposal_id, action, result from proposal_events
      where proposal_id = any(${ids}::uuid[]) and action <> 'dismiss'
      order by proposal_id, id desc`,
  ]);
  const offers = await getOffers([...new Set([...lines.map((l) => l.offerId), ...events.flatMap((e) => e.result.offerId ?? [])])], locale);
  const offerById = new Map(offers.map((o) => [o.id, o]));
  const linesByProposal = Map.groupBy(lines, (l) => l.proposalId);

  return proposals.map((proposal) => {
    const ownLines = linesByProposal.get(proposal.proposalId) ?? [];
    const byMeal = Map.groupBy(ownLines, (l) => `${l.date} ${l.mealTime}`);
    // Dishes the shop no longer offers are not in offer_details. Hide a meal with any missing dish and count it as missing
    const meals = [...byMeal.values()].flatMap((rows): PlanMeal[] => {
      const dishes = rows.flatMap((l) => offerById.get(l.offerId) ?? []);
      if (dishes.length < rows.length) return [];
      const { date, mealTime, score, reason } = rows[0]!;
      return [{ date, mealTime, dishes, score, reason, price: rows.reduce((sum, l) => sum + l.price, 0) }];
    });
    const conditions = fromStored<SearchConditions>(proposal.conditions, budgets.plan);
    // A plan made under a weekly budget may have a meal above the average. Raise the limit so that it can still be edited
    if (proposal.conditions.mealBudget === undefined) {
      conditions.budget = Math.max(conditions.budget, ...meals.map((meal) => meal.price));
    }
    const event = events.find((e) => e.proposalId === proposal.proposalId);
    return {
      ...proposal,
      conditions,
      meals,
      total: meals.reduce((sum, meal) => sum + meal.price, 0) + proposal.shipping,
      missing: wantedSlots(conditions, proposal.weekStart).length - meals.length,
      gone: byMeal.size - meals.length,
      repriced: ownLines.some((l) => (offerById.get(l.offerId)?.price ?? l.price) !== l.price),
      notice: event ? ({ action: event.action, ...event.result, dish: offerById.get(event.result.offerId ?? "")?.name } as PlanNotice) : null,
    };
  });
}

/** Saved plans, by starting week */
export async function getSavedPlans(userId: string, locale: Locale): Promise<Plan[]> {
  const rows = await db()<{ groupId: string }[]>`
    select group_id from proposals
    where user_id = ${userId} and status = 'proposed' and saved_at is not null`;
  const plans = await getPlans(userId, rows.map((r) => r.groupId), locale);
  return plans.sort((a, b) => (a.weekStart < b.weekStart ? -1 : a.weekStart > b.weekStart ? 1 : 0));
}

/** The user's own latest version if it is still valid, or else null */
export async function getCurrentPlan(userId: string, proposalId: string, locale: Locale): Promise<Plan | null> {
  const [row] = await db()<{ groupId: string }[]>`
    select group_id from proposals where id = ${proposalId} and user_id = ${userId}`;
  if (!row) return null;
  const [plan] = await getPlans(userId, [row.groupId], locale);
  return plan && plan.proposalId === proposalId && plan.status === "proposed" ? plan : null;
}

// Write --------------------------------------------------------------------

type NewVersion = Pick<Plan, "groupId" | "source" | "weekStart" | "conditions" | "meals" | "shipping"> & {
  version: number;
  savedAt: Date | null;
};

/** Stores a version. Returns null and does nothing if the week already has a suggestion */
export async function insertProposal(
  tx: TransactionSql, userId: string, now: Date, proposal: NewVersion,
): Promise<string | null> {
  const { groupId, version, source, weekStart, conditions, meals, shipping, savedAt } = proposal;
  const [created] = await tx<{ id: string }[]>`
    insert into proposals (group_id, version, user_id, source, week_start, conditions, shipping, saved_at, created_at)
    values (${groupId}, ${version}, ${userId}, ${source}, ${weekStart}::date, ${tx.json(toStored(conditions))},
      ${shipping}, ${savedAt}, ${now})
    on conflict do nothing
    returning id`;
  if (!created) return null;
  await tx`insert into proposal_lines ${tx(
    meals.flatMap(({ date, mealTime, dishes, score, reason }) =>
      dishes.map((dish, position) => ({
        proposalId: created.id, offerId: dish.id, eatDate: date, mealTime, position, price: dish.price, score, reason,
      })),
    ),
  )}`;
  return created.id;
}

/** Replaces the user's own valid proposal with a new version and returns its ID. null for an old version */
export async function addVersion(
  tx: TransactionSql, userId: string, now: Date, proposalId: string, next: Omit<NewVersion, "version" | "savedAt">,
): Promise<string | null> {
  const [locked] = await tx<{ version: number; savedAt: Date | null }[]>`
    select version, saved_at from proposals
    where id = ${proposalId} and user_id = ${userId} and status = 'proposed' for update`;
  if (!locked) return null;
  await tx`update proposals set status = 'superseded' where id = ${proposalId}`;
  return insertProposal(tx, userId, now, { ...next, version: locked.version + 1, savedAt: locked.savedAt });
}

async function addEvent(
  tx: TransactionSql, proposalId: string, action: PlanNotice["action"] | "dismiss", now: Date, result: object = {},
): Promise<void> {
  await tx`insert into proposal_events (proposal_id, action, result, created_at)
    values (${proposalId}, ${action}, ${tx.json({ ...result })}, ${now})`;
}

/** Why it could not be changed. stale means an old version or a skipped proposal */
export type ReviseFailure = "stale" | "unavailable" | "last" | Violation;

/** slot is the meal that changed. note is stored with the event */
type Revision = { slot: MealSlot; meals: PlanMeal[]; note?: { movedFrom: MealSlot; swapped: boolean } | { offerId: string } };

/**
 * Keeps the proposed prices of unchanged dishes and the meals the shop stopped offering in the new version,
 * so that the order review still reports them. A meal moved to the day of a stopped one swaps with it.
 */
async function keepReports(
  tx: TransactionSql, old: Plan, created: string, move: { from: MealSlot; to: MealSlot } | null,
): Promise<void> {
  await tx`
    update proposal_lines n set price = o.price from proposal_lines o
    where n.proposal_id = ${created} and o.proposal_id = ${old.proposalId} and o.offer_id = n.offer_id`;
  if (old.gone === 0) return;
  const moved = tx`(${move !== null} and eat_date = ${move?.to.date ?? null}::date and meal_time = ${move?.to.mealTime ?? null})`;
  await tx`
    insert into proposal_lines (proposal_id, offer_id, eat_date, meal_time, position, price, score, reason)
    select ${created}, offer_id, case when ${moved} then ${move?.from.date ?? null}::date else eat_date end,
      case when ${moved} then ${move?.from.mealTime ?? null} else meal_time end, position, price, score, reason
    from proposal_lines where proposal_id = ${old.proposalId}
      and eat_date::text || ' ' || meal_time <> all(${old.meals.map((m) => `${m.date} ${m.mealTime}`)}::text[])`;
}

/** Changes the meals and makes a new version. If decide returns null, only records the attempt */
async function revise(
  userId: string,
  proposalId: string,
  action: Priority | "edit" | "remove",
  now: Date,
  decide: (plan: Plan) => Promise<Revision | ReviseFailure | null>,
  /** Runs in the same transaction. change is null if nothing could change */
  log?: (tx: TransactionSql, plan: Plan, change: PlanChange | null) => Promise<void>,
): Promise<ReviseFailure | null> {
  const plan = await getCurrentPlan(userId, proposalId, DEFAULT_LOCALE);
  if (!plan) return "stale";
  const revision = await decide(plan);
  if (typeof revision === "string") return revision;

  return db().begin(async (tx) => {
    // Advance one version at a time, even when pressed twice at once
    const [locked] = await tx<{ version: number; savedAt: Date | null }[]>`
      select version, saved_at from proposals
      where id = ${proposalId} and user_id = ${userId} and status = 'proposed' for update`;
    if (!locked) return "stale";
    if (!revision) {
      await addEvent(tx, proposalId, action, now, { found: false });
      await log?.(tx, plan, null);
      return null;
    }
    const { slot, meals, note } = revision;
    // Only what this change does, at the current prices. What the shops changed is left for the order review
    const totalOf = (of: Meal[]) => of.reduce((sum, m) => sum + mealPrice(m), 0) + shippingOf(of);
    const fee = shippingOf(plan.meals);
    // ponytail: a changed fee is only kept while the deliveries cost the same. Store the fee per delivery to keep it always
    const shipping = shippingOf(meals) === fee ? plan.shipping : shippingOf(meals);
    const change: PlanChange = {
      date: slot.date, mealTime: slot.mealTime, priceDiff: totalOf(meals) - totalOf(plan.meals),
      minutesDiff: minutesOf(meals) - minutesOf(plan.meals),
    };
    await tx`update proposals set status = 'superseded' where id = ${proposalId}`;
    const created = await insertProposal(tx, userId, now, {
      ...plan, meals, shipping, version: locked.version + 1, savedAt: locked.savedAt,
    });
    await keepReports(tx, plan, created!, note && "movedFrom" in note ? { from: note.movedFrom, to: slot } : null);
    await addEvent(tx, created!, action, now, { found: true, ...change, ...note });
    await log?.(tx, plan, change);
    return null;
  });
}

const minutesOf = (meals: Meal[]) => meals.reduce((sum, meal) => sum + mealMinutes(meal), 0);
const limitsOf = (plan: Plan, rules: PlanningRules) => ({ ...rules, budget: plan.conditions.budget });

/** Makes the whole week cheaper, better or less work by replacing the one meal that helps the most */
export async function tunePlan(
  userId: string, prefs: Preferences, proposalId: string, by: Priority, now = new Date(),
  log?: Parameters<typeof revise>[5],
): Promise<ReviseFailure | null> {
  return revise(userId, proposalId, by, now, async (plan) => {
    const rules = await getPlanningRules();
    const { conditions, meals, weekStart } = plan;
    const stock = weekStock(await findWeekOffers(prefs, conditions, weekStart, now, DEFAULT_LOCALE), weekStart);
    // Every meal, even those that stay, must be orderable now and match the current preferences
    const available = new Set(stock.map((o) => o.id));
    if (!meals.every((m) => m.dishes.every((d) => available.has(d.id)))) return "unavailable";
    const { bySlot } = findCandidates(conditions, stock, meals, rules);
    const found = tuneWeek(meals, bySlot, by, conditions, rules);
    return found && { slot: found.meal, meals: meals.with(found.index, found.meal) };
  }, log);
}

/** Replaces a meal with the dishes the user chose */
export async function replaceMeal(
  userId: string, prefs: Preferences, proposalId: string, slot: MealSlot, offerIds: string[], now = new Date(),
): Promise<ReviseFailure | null> {
  return revise(userId, proposalId, "edit", now, async (plan) => {
    const index = plan.meals.findIndex((m) => sameSlot(m, slot));
    if (index < 0) return "stale";
    const rules = await getPlanningRules();
    const { conditions, weekStart } = plan;
    const stock = weekStock(await findWeekOffers(prefs, conditions, weekStart, now, DEFAULT_LOCALE), weekStart);
    const dishes = offerIds.flatMap((id) => stock.find((o) => o.id === id && canEat(o, slot)) ?? []);
    if (dishes.length < offerIds.length || !isMeal(dishes)) return "unavailable";
    const { rate } = findCandidates(conditions, stock, plan.meals, rules);
    const meal = rate({ ...slot, dishes });
    const week = checkChange(plan.meals, index, meal, limitsOf(plan, rules));
    return typeof week === "string" ? week : { slot, meals: plan.meals.with(index, meal) };
  });
}

/** The days and mealtimes a meal of the plan can move to, earliest first */
export function slotsOf(plan: Pick<Plan, "conditions" | "weekStart" | "meals">): MealSlot[] {
  const wanted = wantedSlots(plan.conditions, plan.weekStart);
  const others = plan.meals.filter((meal) => !wanted.some((slot) => sameSlot(slot, meal)));
  const key = ({ date, mealTime }: MealSlot) => `${date} ${mealTime === "lunch" ? 0 : 1}`;
  return [...wanted, ...others.map(({ date, mealTime }) => ({ date, mealTime }))].sort((a, b) => (key(a) < key(b) ? -1 : 1));
}

/**
 * Moves a meal to another day, and swaps it with the meal there if there is one. The dishes stay the same.
 * Each dish switches to its offer for the new day. Without one it keeps its offer, and the order review reports it.
 */
export async function moveMeal(
  userId: string, prefs: Preferences, proposalId: string, from: MealSlot, to: MealSlot, now = new Date(),
): Promise<ReviseFailure | null> {
  return revise(userId, proposalId, "edit", now, async (plan) => {
    const moved = plan.meals.find((m) => sameSlot(m, from));
    if (!moved || sameSlot(from, to) || !slotsOf(plan).some((slot) => sameSlot(slot, to))) return "stale";
    const other = plan.meals.find((m) => sameSlot(m, to));
    const stock = weekStock(await findWeekOffers(prefs, plan.conditions, plan.weekStart, now, DEFAULT_LOCALE), plan.weekStart);
    const put = (meal: PlanMeal, { date, mealTime }: MealSlot): PlanMeal => {
      const slot = { date, mealTime };
      const dishes = meal.dishes.map((dish) =>
        canEat(dish, slot) ? dish : stock.find((o) => o.menuId === dish.menuId && canEat(o, slot)) ?? dish);
      return { ...meal, ...slot, dishes, price: mealPrice({ dishes }) };
    };
    const meals = plan.meals.map((meal) => (meal === moved ? put(meal, to) : meal === other ? put(meal, from) : meal));
    return { slot: to, meals, note: { movedFrom: from, swapped: other !== undefined } };
  });
}

/** For each of the slots, the best other meal that can be ordered and fits the rest of the plan */
export async function findReplacements(
  prefs: Preferences, plan: Plan, slots: MealSlot[], locale: Locale, now = new Date(),
): Promise<PlanMeal[]> {
  if (slots.length === 0) return [];
  const [rules, offers] = await Promise.all([
    getPlanningRules(), findWeekOffers(prefs, plan.conditions, plan.weekStart, now, locale),
  ]);
  const { bySlot } = findCandidates(plan.conditions, usableOffers(plan.conditions, weekStock(offers, plan.weekStart)), slots, rules);
  let { meals } = plan;
  return slots.flatMap((slot, i) => {
    const index = meals.findIndex((m) => sameSlot(m, slot));
    const found = bySlot[i]!.find((meal) => typeof checkChange(meals, index, meal, limitsOf(plan, rules)) !== "string");
    // Counts as taken, so that two slots never get the same dish
    if (found) meals = meals.with(index, found);
    return found ?? [];
  });
}

/** The version of the user's own proposal that is valid now */
export async function getNewestId(userId: string, proposalId: string): Promise<string | null> {
  const [row] = await db()<{ id: string }[]>`
    select id from proposals where user_id = ${userId} and status = 'proposed'
      and group_id = (select group_id from proposals where id = ${proposalId} and user_id = ${userId})`;
  return row?.id ?? null;
}

/** Makes a new version at the current prices and fees and returns its ID. Drops meals no longer offered. null for an old version */
export async function repricePlan(userId: string, proposalId: string, now = new Date()): Promise<string | null> {
  const plan = await getCurrentPlan(userId, proposalId, DEFAULT_LOCALE);
  if (!plan || plan.meals.length === 0) return null;
  return db().begin((tx) => addVersion(tx, userId, now, proposalId, { ...plan, shipping: shippingOf(plan.meals) }));
}

/**
 * Moves the plan a guest chose to the member who logged in. Moves only that plan, not the rest of the chat.
 * Only pass a guestId read from a verified cookie.
 */
export async function movePlan(guestId: string, memberId: string, proposalId: string): Promise<void> {
  await db().begin(async (tx) => {
    const [row] = await tx<{ groupId: string }[]>`
      select p.group_id from proposals p join profiles g on g.id = p.user_id and g.email is null
      where p.id = ${proposalId} and p.user_id = ${guestId} and p.status = 'proposed' for update of p`;
    if (!row) return;
    // There is one suggestion a week, so move it as a searched plan to avoid clashing with the member's own
    await tx`
      update proposals set user_id = ${memberId}, source = 'panel', conditions = case conditions ->> 'method'
        when 'registered' then conditions || '{"method": "any"}' else conditions end
      where group_id = ${row.groupId}`;
    await tx`
      insert into chat_messages (user_id, kind, payload)
      select ${memberId}, kind, payload from chat_messages
      where user_id = ${guestId} and kind = 'proposal' and payload ->> 'groupId' = ${row.groupId}
      order by id desc limit 1`;
    // If the member has no preferences yet, use the guest's, so that excluded allergens are not lost
    await tx`
      insert into preferences select (jsonb_populate_record(p, jsonb_build_object('user_id', ${memberId}::uuid))).*
      from preferences p where user_id = ${guestId} on conflict (user_id) do nothing`;
  });
}

/** Removes a meal. The last one cannot be removed (skip the plan instead) */
export async function removeMeal(
  userId: string, proposalId: string, slot: MealSlot, now = new Date(),
): Promise<ReviseFailure | null> {
  return revise(userId, proposalId, "remove", now, async (plan) => {
    const removed = plan.meals.find((m) => sameSlot(m, slot));
    if (!removed) return "stale";
    return plan.meals.length === 1 ? "last"
      : { slot, meals: plan.meals.filter((m) => m !== removed), note: { offerId: removed.dishes[0]!.id } };
  });
}

/** Saves or unsaves. Does not reserve prices or stock */
export async function savePlan(
  userId: string, proposalId: string, saved: boolean, now = new Date(),
): Promise<ReviseFailure | null> {
  return db().begin(async (tx) => {
    const [row] = await tx`
      update proposals set saved_at = ${saved ? now : null}
      where id = ${proposalId} and user_id = ${userId} and status = 'proposed' returning id`;
    if (!row) return "stale";
    await addEvent(tx, proposalId, saved ? "save" : "unsave", now);
    return null;
  });
}

/** Skips this week. Only changes the user's own valid proposal */
export async function dismissPlan(
  userId: string, proposalId: string, now = new Date(),
): Promise<ReviseFailure | null> {
  return db().begin(async (tx) => {
    const [row] = await tx`
      update proposals set status = 'dismissed'
      where id = ${proposalId} and user_id = ${userId} and status = 'proposed' returning id`;
    if (!row) return "stale";
    await addEvent(tx, proposalId, "dismiss", now);
    return null;
  });
}

// Put an item into a plan --------------------------------------------------

export type Placement = {
  plan: Pick<Plan, "proposalId" | "source" | "weekStart" | "saved">;
  /** problem is the weekly rule that adding it would break */
  meals: { meal: PlanMeal; offerId: string; problem: Violation | null }[];
};

/** The user's proposals and meals that can take the dish. Only days that fit the plan's conditions, stock and allergens */
export async function getPlacements(
  userId: string, prefs: Preferences, menuId: string, locale: Locale, now = new Date(),
): Promise<Placement[]> {
  const groups = await db()<{ groupId: string }[]>`
    select group_id from proposals
    where user_id = ${userId} and status = 'proposed' and week_start >= ${mondayOf(jstDate(now))}::date
    order by created_at desc limit ${MAX_PLACEMENT_PLANS}`;
  const plans = await getPlans(userId, groups.map((g) => g.groupId), locale);
  const rules = await getPlanningRules();
  const placements = await Promise.all(plans.map(async (plan): Promise<Placement> => {
    const { conditions, weekStart, proposalId, source, saved } = plan;
    const offers = weekStock(await findWeekOffers(prefs, conditions, weekStart, now, locale), weekStart)
      .filter((o) => o.menuId === menuId);
    const meals = plan.meals.flatMap((meal) => {
      const offer = offers.find((o) => canEat(o, meal));
      // Sides and staples only go with a main
      const fits = offer && (offer.role === "set" || offer.role === "main" || meal.dishes[0]!.role === "main");
      if (!fits || meal.dishes.some((d) => d.menuId === menuId)) return [];
      const changed: Meal = { ...meal, dishes: withDish(meal.dishes, offer, []) };
      const week = checkChange(plan.meals, plan.meals.indexOf(meal), changed, limitsOf(plan, rules));
      return [{ meal, offerId: offer.id, problem: typeof week === "string" ? week : null }];
    });
    return { plan: { proposalId, source, weekStart, saved }, meals };
  }));
  const order = groups.map((g) => g.groupId);
  const groupOf = new Map(plans.map((p) => [p.proposalId, p.groupId]));
  return placements.filter((p) => p.meals.length > 0)
    .sort((a, b) => order.indexOf(groupOf.get(a.plan.proposalId)!) - order.indexOf(groupOf.get(b.plan.proposalId)!));
}

// Edit a meal --------------------------------------------------------------

export type MealEditorData = {
  plan: Plan;
  meal: PlanMeal;
  /** What can be chosen for the day */
  offers: Offer[];
  /** Candidates for automatic choices, highest score first */
  candidates: Meal[];
  levels: LevelOption[];
  rules: Pick<PlanningRules, "maxProviders" | "maxFrozen">;
};

export async function getMealEditor(
  userId: string, prefs: Preferences, proposalId: string, slot: MealSlot, locale: Locale, now = new Date(),
): Promise<MealEditorData | null> {
  const plan = await getCurrentPlan(userId, proposalId, locale);
  const meal = plan?.meals.find((m) => sameSlot(m, slot));
  if (!plan || !meal) return null;
  const [rules, found, levels] = await Promise.all([
    getPlanningRules(), findWeekOffers(prefs, plan.conditions, plan.weekStart, now, locale), listLevels(locale),
  ]);
  const offers = weekStock(found, plan.weekStart).filter((o) => canEat(o, slot));
  const candidates = findCandidates(plan.conditions, offers, [slot], rules).bySlot[0]!
    .map(({ date, mealTime, dishes }) => ({ date, mealTime, dishes }));
  const { maxProviders, maxFrozen } = rules;
  return { plan, meal, offers, candidates, levels, rules: { maxProviders, maxFrozen } };
}
