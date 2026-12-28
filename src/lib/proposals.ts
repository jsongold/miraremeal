import "server-only";
import type { TransactionSql } from "postgres";
import { jstDate, mondayOf } from "./dates";
import { db } from "./db";
import type { Locale } from "./i18n/locales";
import { DEFAULT_LOCALE } from "./i18n/locales";
import { findWeekOffers, getOffers, listLevels } from "./offers";
import {
  canEat, checkWeek, findCandidates, isMeal, mealMinutes, mealPrice, sameSlot, shippingOf, tuneWeek, wantedSlots,
  weekStock, withDish, type Violation,
} from "./planner";
import { getPlanningRules } from "./settings";
import type {
  LevelOption, Meal, MealSlot, Offer, Plan, PlanChange, PlanMeal, PlanNotice, PlanningRules, Preferences, Priority,
} from "./types";

// 献立の提案。中身を変えるたびに新しい版を作り、古い版は変えられなくする。

/** 商品を入れる先として見せる献立の数 */
const MAX_PLACEMENT_PLANS = 3;

// 読む -------------------------------------------------------------------

type ProposalRow = Omit<Plan, "meals" | "total" | "missing" | "gone" | "repriced" | "notice">;
type LineRow = MealSlot & Pick<PlanMeal, "price" | "score" | "reason"> & { proposalId: string; offerId: string };
type EventRow = { proposalId: string; action: PlanNotice["action"]; result: object };

/** 本人の提案の、最新の版だけを返す */
export async function getPlans(userId: string, groupIds: string[], locale: Locale): Promise<Plan[]> {
  const sql = db();
  const proposals = await sql<ProposalRow[]>`
    select distinct on (group_id) group_id, id as proposal_id, source, status,
      week_start::text as week_start, conditions, shipping, saved_at is not null as saved
    from proposals where user_id = ${userId} and group_id = any(${groupIds}::uuid[])
    order by group_id, version desc`;
  const ids = proposals.map((p) => p.proposalId);
  const [lines, events] = await Promise.all([
    sql<LineRow[]>`
      select proposal_id, offer_id, eat_date::text as date, meal_time, price, score::float8 as score, reason
      from proposal_lines where proposal_id = any(${ids}::uuid[])
      order by eat_date, meal_time = 'dinner', position`,
    sql<EventRow[]>`
      select distinct on (proposal_id) proposal_id, action, result from proposal_events
      where proposal_id = any(${ids}::uuid[]) and action <> 'dismiss'
      order by proposal_id, id desc`,
  ]);
  const offers = await getOffers([...new Set(lines.map((l) => l.offerId))], locale);
  const offerById = new Map(offers.map((o) => [o.id, o]));
  const linesByProposal = Map.groupBy(lines, (l) => l.proposalId);

  return proposals.map((proposal) => {
    const ownLines = linesByProposal.get(proposal.proposalId) ?? [];
    const byMeal = Map.groupBy(ownLines, (l) => `${l.date} ${l.mealTime}`);
    // お店が提供をやめた品は offer_details に出ない。1品でも欠けた食事は見せず、足りない食数に数える
    const meals = [...byMeal.values()].flatMap((rows): PlanMeal[] => {
      const dishes = rows.flatMap((l) => offerById.get(l.offerId) ?? []);
      if (dishes.length < rows.length) return [];
      const { date, mealTime, score, reason } = rows[0]!;
      return [{ date, mealTime, dishes, score, reason, price: rows.reduce((sum, l) => sum + l.price, 0) }];
    });
    const event = events.find((e) => e.proposalId === proposal.proposalId);
    return {
      ...proposal,
      meals,
      total: meals.reduce((sum, meal) => sum + meal.price, 0) + proposal.shipping,
      missing: wantedSlots(proposal.conditions, proposal.weekStart).length - meals.length,
      gone: byMeal.size - meals.length,
      repriced: ownLines.some((l) => (offerById.get(l.offerId)?.price ?? l.price) !== l.price),
      notice: event ? ({ action: event.action, ...event.result } as PlanNotice) : null,
    };
  });
}

/** 保存中の献立。始まる週の順 */
export async function getSavedPlans(userId: string, locale: Locale): Promise<Plan[]> {
  const rows = await db()<{ groupId: string }[]>`
    select group_id from proposals
    where user_id = ${userId} and status = 'proposed' and saved_at is not null`;
  const plans = await getPlans(userId, rows.map((r) => r.groupId), locale);
  return plans.sort((a, b) => (a.weekStart < b.weekStart ? -1 : a.weekStart > b.weekStart ? 1 : 0));
}

/** 本人の、まだ有効な最新の版。なければ null */
export async function getCurrentPlan(userId: string, proposalId: string, locale: Locale): Promise<Plan | null> {
  const [row] = await db()<{ groupId: string }[]>`
    select group_id from proposals where id = ${proposalId} and user_id = ${userId}`;
  if (!row) return null;
  const [plan] = await getPlans(userId, [row.groupId], locale);
  return plan && plan.proposalId === proposalId && plan.status === "proposed" ? plan : null;
}

// 書く -------------------------------------------------------------------

type NewVersion = Pick<Plan, "groupId" | "source" | "weekStart" | "conditions" | "meals" | "shipping"> & {
  version: number;
  savedAt: Date | null;
};

/** 版を1つ保存する。その週のおすすめがすでにあれば、何もせず null を返す */
export async function insertProposal(
  tx: TransactionSql, userId: string, now: Date, proposal: NewVersion,
): Promise<string | null> {
  const { groupId, version, source, weekStart, conditions, meals, shipping, savedAt } = proposal;
  const [created] = await tx<{ id: string }[]>`
    insert into proposals (group_id, version, user_id, source, week_start, conditions, shipping, saved_at, created_at)
    values (${groupId}, ${version}, ${userId}, ${source}, ${weekStart}::date, ${tx.json(conditions)},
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

async function addEvent(
  tx: TransactionSql, proposalId: string, action: PlanNotice["action"] | "dismiss", now: Date, result: object = {},
): Promise<void> {
  await tx`insert into proposal_events (proposal_id, action, result, created_at)
    values (${proposalId}, ${action}, ${tx.json({ ...result })}, ${now})`;
}

/** 変えられなかった理由。stale は、古い版か、見送った提案 */
export type ReviseFailure = "stale" | "unavailable" | "last" | Violation;

type Revision = { slot: MealSlot; meal: PlanMeal | null };

/** 今の版の1食を替えるか外し、新しい版を作る。decide が null を返したら、版は変えずに記録だけ残す */
async function revise(
  userId: string,
  proposalId: string,
  action: Priority | "edit" | "remove",
  now: Date,
  decide: (plan: Plan) => Promise<Revision | ReviseFailure | null>,
): Promise<ReviseFailure | null> {
  const plan = await getCurrentPlan(userId, proposalId, DEFAULT_LOCALE);
  if (!plan) return "stale";
  const revision = await decide(plan);
  if (typeof revision === "string") return revision;

  return db().begin(async (tx) => {
    // 同時に2回押されても、版は1つずつ進める
    const [locked] = await tx<{ version: number; savedAt: Date | null }[]>`
      select version, saved_at from proposals
      where id = ${proposalId} and user_id = ${userId} and status = 'proposed' for update`;
    if (!locked) return "stale";
    if (!revision) {
      await addEvent(tx, proposalId, action, now, { found: false });
      return null;
    }
    const { slot, meal } = revision;
    const old = plan.meals.find((m) => sameSlot(m, slot))!;
    const meals = plan.meals.flatMap((m) => (m === old ? (meal ? [meal] : []) : [m]));
    const shipping = shippingOf(meals);
    // 価格はお店が変えることがあるので、新しい版は今の価格で数え直す
    const total = meals.reduce((sum, m) => sum + mealPrice(m), 0) + shipping;
    const change: PlanChange = {
      date: slot.date, mealTime: slot.mealTime, priceDiff: total - plan.total,
      minutesDiff: (meal ? mealMinutes(meal) : 0) - mealMinutes(old),
    };
    await tx`update proposals set status = 'superseded' where id = ${proposalId}`;
    const created = await insertProposal(tx, userId, now, {
      ...plan, meals, shipping, version: locked.version + 1, savedAt: locked.savedAt,
    });
    await addEvent(tx, created!, action, now, { found: true, ...change });
    return null;
  });
}

const limitsOf = (plan: Plan, rules: PlanningRules) => ({ ...rules, budget: plan.conditions.budget });

/** 週全体を、安く、質を上げる、手間を減らす。いちばん効く1食だけを替える */
export async function tunePlan(
  userId: string, prefs: Preferences, proposalId: string, by: Priority, now = new Date(),
): Promise<ReviseFailure | null> {
  return revise(userId, proposalId, by, now, async (plan) => {
    const rules = await getPlanningRules();
    const { conditions, meals, weekStart } = plan;
    const stock = weekStock(await findWeekOffers(prefs, conditions, weekStart, now, DEFAULT_LOCALE), weekStart);
    // 替えない食事も含めて、今注文できて、今の好みに合うものだけにする
    const available = new Set(stock.map((o) => o.id));
    if (!meals.every((m) => m.dishes.every((d) => available.has(d.id)))) return "unavailable";
    const { bySlot } = findCandidates(conditions, stock, meals, rules);
    const mealsAtHand = bySlot.map((list) => list.filter((m) => m.price <= maxMealPrice(plan, rules)));
    const found = tuneWeek(meals, mealsAtHand, by, conditions, rules);
    return found && { slot: found.meal, meal: found.meal };
  });
}

const maxMealPrice = ({ conditions, weekStart }: Plan, rules: PlanningRules) =>
  (conditions.budget / wantedSlots(conditions, weekStart).length) * rules.maxPriceRatio;

/** 1食を、利用者が選んだ品に替える */
export async function replaceMeal(
  userId: string, prefs: Preferences, proposalId: string, slot: MealSlot, offerIds: string[], now = new Date(),
): Promise<ReviseFailure | null> {
  return revise(userId, proposalId, "edit", now, async (plan) => {
    if (!plan.meals.some((m) => sameSlot(m, slot))) return "stale";
    const rules = await getPlanningRules();
    const { conditions, weekStart } = plan;
    const stock = weekStock(await findWeekOffers(prefs, conditions, weekStart, now, DEFAULT_LOCALE), weekStart);
    const dishes = offerIds.flatMap((id) => stock.find((o) => o.id === id && canEat(o, slot)) ?? []);
    if (dishes.length < offerIds.length || !isMeal(dishes)) return "unavailable";
    const { rate } = findCandidates(conditions, stock, plan.meals, rules);
    const meal = rate({ ...slot, dishes });
    const week = checkWeek(plan.meals.map((m) => (sameSlot(m, slot) ? meal : m)), limitsOf(plan, rules));
    return typeof week === "string" ? week : { slot, meal };
  });
}

/** 今の価格と送料で新しい版を作り、その番号を返す。お店が提供をやめた食事は外す。古い版なら null */
export async function repricePlan(userId: string, proposalId: string, now = new Date()): Promise<string | null> {
  const plan = await getCurrentPlan(userId, proposalId, DEFAULT_LOCALE);
  if (!plan || plan.meals.length === 0) return null;
  return db().begin(async (tx) => {
    const [locked] = await tx<{ version: number; savedAt: Date | null }[]>`
      select version, saved_at from proposals
      where id = ${proposalId} and user_id = ${userId} and status = 'proposed' for update`;
    if (!locked) return null;
    await tx`update proposals set status = 'superseded' where id = ${proposalId}`;
    return insertProposal(tx, userId, now, {
      ...plan, shipping: shippingOf(plan.meals), version: locked.version + 1, savedAt: locked.savedAt,
    });
  });
}

/**
 * 登録前に選んだ献立を、ログインした会員に移す。選んだ1つだけで、ほかの会話は移さない。
 * guestId は、確かめた Cookie から読んだものだけを渡す。
 */
export async function movePlan(guestId: string, memberId: string, proposalId: string): Promise<void> {
  await db().begin(async (tx) => {
    const [row] = await tx<{ groupId: string }[]>`
      select p.group_id from proposals p join profiles g on g.id = p.user_id and g.email is null
      where p.id = ${proposalId} and p.user_id = ${guestId} and p.status = 'proposed' for update of p`;
    if (!row) return;
    // おすすめは週に1つだけなので、会員のおすすめと重ならないよう、自分で探した献立として移す
    await tx`
      update proposals set user_id = ${memberId}, source = 'panel', conditions = case conditions ->> 'method'
        when 'registered' then conditions || '{"method": "any"}' else conditions end
      where group_id = ${row.groupId}`;
    await tx`
      insert into chat_messages (user_id, kind, payload)
      select ${memberId}, kind, payload from chat_messages
      where user_id = ${guestId} and kind = 'proposal' and payload ->> 'groupId' = ${row.groupId}`;
    // 会員がまだ好みを答えていなければ、登録前の好みを使う。除くアレルゲンを落とさないため
    await tx`
      insert into preferences select (jsonb_populate_record(p, jsonb_build_object('user_id', ${memberId}::uuid))).*
      from preferences p where user_id = ${guestId} on conflict (user_id) do nothing`;
  });
}

/** 1食を外す。最後の1食は外せない（見送りを使う） */
export async function removeMeal(
  userId: string, proposalId: string, slot: MealSlot, now = new Date(),
): Promise<ReviseFailure | null> {
  return revise(userId, proposalId, "remove", now, async (plan) => {
    if (!plan.meals.some((m) => sameSlot(m, slot))) return "stale";
    return plan.meals.length === 1 ? "last" : { slot, meal: null };
  });
}

/** 保存する、または保存から外す。価格と在庫は確保しない */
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

/** 今週は見送る。本人の、まだ有効な提案だけを変える */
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

// 商品を献立に入れる画面 ----------------------------------------------------------

export type Placement = {
  plan: Pick<Plan, "proposalId" | "source" | "weekStart" | "saved">;
  /** problem は、入れると守れなくなる週の決まり */
  meals: { meal: PlanMeal; offerId: string; problem: Violation | null }[];
};

/** その料理を入れられる、本人の提案と食事。献立の条件、在庫、除くアレルゲンに合う日だけを返す */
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
      // 副菜と主食は、主菜のある食事にだけ足せる
      const fits = offer && (offer.role === "set" || offer.role === "main" || meal.dishes[0]!.role === "main");
      if (!fits || meal.dishes.some((d) => d.menuId === menuId)) return [];
      const changed: Meal = { ...meal, dishes: withDish(meal.dishes, offer, []) };
      const week = checkWeek<Meal>(plan.meals.map((m) => (m === meal ? changed : m)), limitsOf(plan, rules));
      return [{ meal, offerId: offer.id, problem: typeof week === "string" ? week : null }];
    });
    return { plan: { proposalId, source, weekStart, saved }, meals };
  }));
  const order = groups.map((g) => g.groupId);
  const groupOf = new Map(plans.map((p) => [p.proposalId, p.groupId]));
  return placements.filter((p) => p.meals.length > 0)
    .sort((a, b) => order.indexOf(groupOf.get(a.plan.proposalId)!) - order.indexOf(groupOf.get(b.plan.proposalId)!));
}

// 1食を変える画面 -------------------------------------------------------------

export type MealEditorData = {
  plan: Plan;
  meal: PlanMeal;
  /** その日に選べる品 */
  offers: Offer[];
  /** 自動で選ぶときの候補。点の高い順 */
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
    .filter((m) => m.price <= maxMealPrice(plan, rules))
    .map(({ date, mealTime, dishes }) => ({ date, mealTime, dishes }));
  const { maxProviders, maxFrozen } = rules;
  return { plan, meal, offers, candidates, levels, rules: { maxProviders, maxFrozen } };
}
