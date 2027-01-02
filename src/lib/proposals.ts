import "server-only";
import type { TransactionSql } from "postgres";
import { fromStored, type Stored, toStored } from "./budget";
import { db } from "./db";
import type { Locale } from "./i18n/locales";
import { DEFAULT_LOCALE } from "./i18n/locales";
import { findWeekOffers, getOffers, listLevels } from "./offers";
import {
  canPlace, checkChange, findCandidates, isMeal, mealMinutes, mealPrice, shippingOf, usableOffers, wantedDates,
  weekStock, type Violation,
} from "./planner";
import { getPanelSettings, getPlanningRules } from "./settings";
import type {
  DateString, LevelOption, Meal, Offer, Plan, PlanChange, PlanMeal, PlanNotice, PlanningRules, Preferences, SearchConditions,
} from "./types";

// Meal plan proposals. Every change makes a new version, and old versions can no longer change.

// Read ---------------------------------------------------------------------

type ProposalRow = Omit<Plan, "conditions" | "meals" | "total" | "missing" | "gone" | "repriced" | "notice"> & {
  conditions: Stored<SearchConditions>;
};
type LineRow = { date: DateString; mealTime: string } & Pick<PlanMeal, "price" | "score" | "reason"> & { proposalId: string; offerId: string };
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

  const sumOf = (rows: LineRow[]) => rows.reduce((sum, l) => sum + l.price, 0);

  return proposals.map((proposal) => {
    const ownLines = linesByProposal.get(proposal.proposalId) ?? [];
    // Dishes the shop no longer offers are not in offer_details. A meal of a plan needs all its dishes, a day of an order does not
    const kept = proposal.conditions.draft ? ownLines.filter((l) => offerById.has(l.offerId))
      : [...Map.groupBy(ownLines, (l) => `${l.date} ${l.mealTime}`).values()].filter((rows) => rows.every((l) => offerById.has(l.offerId))).flat();
    // Older rows can have a lunch and a dinner, which are one day now
    const meals = [...Map.groupBy(kept, (l) => l.date)].map(([date, rows]): PlanMeal => ({
      date, dishes: rows.map((l) => offerById.get(l.offerId)!), score: rows[0]!.score, reason: rows[0]!.reason, price: sumOf(rows),
    }));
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
      missing: wantedDates(conditions, proposal.weekStart).length - meals.length,
      gone: ownLines.length - kept.length,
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
  // Only an order can be empty
  if (meals.length === 0) return created.id;
  // The column is from when lunch and dinner were apart
  await tx`insert into proposal_lines ${tx(
    meals.flatMap(({ date, dishes, score, reason }) =>
      dishes.map((dish, position) => ({
        proposalId: created.id, offerId: dish.id, eatDate: date, mealTime: "lunch", position, price: dish.price, score, reason,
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
  tx: TransactionSql, proposalId: string, action: PlanNotice["action"], now: Date, result: object = {},
): Promise<void> {
  await tx`insert into proposal_events (proposal_id, action, result, created_at)
    values (${proposalId}, ${action}, ${tx.json({ ...result })}, ${now})`;
}

/** Why it could not be changed. stale means an old version or a skipped proposal */
export type ReviseFailure = "stale" | "unavailable" | "last" | Violation;

/** date is the day that changed. note is stored with the event */
type Revision = { date: DateString; meals: PlanMeal[]; note?: { offerId: string } };

/**
 * Keeps the proposed prices of unchanged dishes and what the shop stopped offering in the new version,
 * so that the order review still reports them.
 */
async function keepReports(tx: TransactionSql, old: Plan, created: string): Promise<void> {
  await tx`
    update proposal_lines n set price = o.price from proposal_lines o
    where n.proposal_id = ${created} and o.proposal_id = ${old.proposalId} and o.offer_id = n.offer_id`;
  if (old.gone === 0) return;
  // As dinner, so that a meal hidden for a missing dish stays apart from the rest of its day
  await tx`
    insert into proposal_lines (proposal_id, offer_id, eat_date, meal_time, position, price, score, reason)
    select ${created}, offer_id, eat_date, 'dinner', position, price, score, reason
    from proposal_lines where proposal_id = ${old.proposalId}
      and (eat_date::text <> all(${old.meals.map((m) => m.date)}::text[])
        or offer_id <> all(${old.meals.flatMap((m) => m.dishes.map((d) => d.id))}::uuid[]))
    on conflict do nothing`;
}

/** Changes the meals and makes a new version */
async function revise(
  userId: string,
  proposalId: string,
  action: "edit" | "remove",
  now: Date,
  decide: (plan: Plan) => Promise<Revision | ReviseFailure>,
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
    const { date, meals, note } = revision;
    // Only what this change does, at the current prices. What the shops changed is left for the order review
    const totalOf = (of: Meal[]) => of.reduce((sum, m) => sum + mealPrice(m), 0) + shippingOf(of);
    const fee = shippingOf(plan.meals);
    // ponytail: a changed fee is only kept while the deliveries cost the same. Store the fee per delivery to keep it always
    const shipping = shippingOf(meals) === fee ? plan.shipping : shippingOf(meals);
    const change: PlanChange = {
      date, priceDiff: totalOf(meals) - totalOf(plan.meals),
      minutesDiff: minutesOf(meals) - minutesOf(plan.meals),
    };
    await tx`update proposals set status = 'superseded' where id = ${proposalId}`;
    const created = await insertProposal(tx, userId, now, {
      ...plan, conditions: plan.conditions.draft ? { ...plan.conditions, previous: proposalId } : plan.conditions,
      meals, shipping, version: locked.version + 1, savedAt: locked.savedAt,
    });
    await keepReports(tx, plan, created!);
    await addEvent(tx, created!, action, now, { found: true, ...change, ...note });
    return null;
  });
}

const minutesOf = (meals: Meal[]) => meals.reduce((sum, meal) => sum + mealMinutes(meal), 0);
/** The person picked every dish of an order, so only a replacement's price is limited */
const limitsOf = ({ conditions: { budget, draft } }: Plan, rules: PlanningRules) =>
  ({ ...rules, budget, ...(draft && { maxProviders: Infinity, maxFrozen: Infinity, repeats: true }) });

/** Replaces a meal with the dishes the user chose */
export async function replaceMeal(
  userId: string, prefs: Preferences, proposalId: string, date: DateString, offerIds: string[], now = new Date(),
): Promise<ReviseFailure | null> {
  return revise(userId, proposalId, "edit", now, async (plan) => {
    const index = plan.meals.findIndex((m) => m.date === date);
    if (index < 0) return "stale";
    // A day with more dishes than a meal is not replaced as a whole
    if (!isMeal(plan.meals[index]!.dishes)) return "unavailable";
    const rules = await getPlanningRules();
    const { conditions, weekStart } = plan;
    const stock = weekStock(await findWeekOffers(prefs, conditions, weekStart, now, DEFAULT_LOCALE), weekStart);
    const dishes = offerIds.flatMap((id) => stock.find((o) => o.id === id && canPlace(o, date)) ?? []);
    if (dishes.length < offerIds.length || !isMeal(dishes)) return "unavailable";
    const { rate } = findCandidates(conditions, stock, plan.meals.map((m) => m.date), rules);
    const meal = rate({ date, dishes });
    const week = checkChange(plan.meals, index, meal, limitsOf(plan, rules));
    return typeof week === "string" ? week : { date, meals: plan.meals.with(index, meal) };
  });
}

/** For each of the days, the best other meal that can be ordered and fits the rest of the plan */
export async function findReplacements(
  prefs: Preferences, plan: Plan, dates: DateString[], locale: Locale, now = new Date(),
): Promise<PlanMeal[]> {
  if (dates.length === 0) return [];
  const [rules, offers] = await Promise.all([
    getPlanningRules(), findWeekOffers(prefs, plan.conditions, plan.weekStart, now, locale),
  ]);
  const { byDate } = findCandidates(plan.conditions, usableOffers(plan.conditions, weekStock(offers, plan.weekStart)), dates, rules);
  let { meals } = plan;
  return dates.flatMap((date, i) => {
    const index = meals.findIndex((m) => m.date === date);
    const inPlan = new Set(meals.flatMap((meal) => meal.dishes.map((dish) => dish.menuId)));
    const found = byDate[i]!.find((meal) => !inPlan.has(meal.dishes[0]!.menuId)
      && typeof checkChange(meals, index, meal, limitsOf(plan, rules)) !== "string");
    // Counts as taken, so that two days never get the same dish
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
    const [row] = await tx<{ groupId: string; draft: boolean }[]>`
      select p.group_id, p.conditions -> 'draft' is not null as draft from proposals p join profiles g on g.id = p.user_id and g.email is null
      where p.id = ${proposalId} and p.user_id = ${guestId} and p.status = 'proposed' for update of p`;
    if (!row) return;
    if (row.draft) {
      // There is one order per person. The guest's takes its place, and no dish on either side is lost
      await tx`select from profiles where id = ${memberId} for update`;
      const old = await tx<{ id: string }[]>`
        update proposals set status = 'superseded'
        where user_id = ${memberId} and status = 'proposed' and conditions -> 'draft' is not null returning id`;
      // The member's own week becomes likes, because its days are taken
      await tx`
        insert into saved_items (user_id, menu_id)
        select ${memberId}, menu_id from (
          select menu_id from saved_items where user_id = ${guestId}
          union select o.menu_id from proposal_lines l join offers o on o.id = l.offer_id
            where l.proposal_id = any(${old.map(({ id }) => id)}::uuid[])
        ) liked on conflict do nothing`;
    }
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

/** Removes a meal. The last one cannot be removed */
export async function removeMeal(
  userId: string, proposalId: string, date: DateString, now = new Date(),
): Promise<ReviseFailure | null> {
  return revise(userId, proposalId, "remove", now, async (plan) => {
    const removed = plan.meals.find((m) => m.date === date);
    if (!removed) return "stale";
    return plan.meals.length === 1 ? "last"
      : { date, meals: plan.meals.filter((m) => m !== removed), note: { offerId: removed.dishes[0]!.id } };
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
  userId: string, prefs: Preferences, proposalId: string, date: DateString, locale: Locale, now = new Date(),
): Promise<MealEditorData | null> {
  const plan = await getCurrentPlan(userId, proposalId, locale);
  const meal = plan?.meals.find((m) => m.date === date);
  if (!plan || !meal) return null;
  const [rules, found, levels] = await Promise.all([
    getPlanningRules(), findWeekOffers(prefs, plan.conditions, plan.weekStart, now, locale), listLevels(locale),
  ]);
  const offers = weekStock(found, plan.weekStart).filter((o) => canPlace(o, date));
  const candidates = findCandidates(plan.conditions, offers, [date], rules).byDate[0]!
    .map(({ dishes }) => ({ date, dishes }));
  const { maxProviders, maxFrozen } = rules;
  return { plan, meal, offers, candidates, levels, rules: { maxProviders, maxFrozen } };
}
