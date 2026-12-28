import "server-only";
import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { addDays, jstDate, mondayOf } from "./dates";
import { db } from "./db";
import { DEFAULT_LOCALE, type Locale } from "./i18n/locales";
import { buildPlan, findItems, inSlot, wantedSlots } from "./planner";
import type {
  ChatEntry, DateString, ItemsHint, MealTime, Offer, Picked, Plan, PlanLine, Preferences, SearchConditions,
  Shortage,
} from "./types";

const WEEKS_AHEAD = 4;
const BUDGET_STEP = 100;

// 読む -------------------------------------------------------------------

// 保存する1件。文章があるのは、利用者が書いたものだけ。excluded はアレルゲンの id
type NewMessage =
  | { kind: "text"; body: string }
  | { kind: "request"; payload: { conditions: SearchConditions } }
  | { kind: "guide" }
  | {
      kind: "proposal";
      payload: { groupId: string; picked: Picked; excluded: string[]; shortage: Shortage | null };
    }
  | {
      kind: "items";
      payload: {
        conditions: SearchConditions; weekStart: DateString; offerIds: string[]; excluded: string[];
      };
    }
  | { kind: "no-result"; payload: { hint: Shortage | ItemsHint; excluded: string[] } };
type MessageRow = { id: string; createdAt: Date } & NewMessage;
type ProposalRow = Omit<Plan, "lines" | "total" | "missing"> & { groupId: string };
type LineRow = Omit<PlanLine, "offer"> & { proposalId: string; offerId: string };

const offerColumns = (locale: Locale) => db()`
  id, menu_id, coalesce(name_translations ->> ${locale}::text, name) as name, kind, price, image, kcal, protein, fat, carbs, salt, allergens,
  provider_id, provider_name, pickup_date::text as pickup_date, meal_time,
  pickup_start, pickup_end, consume_by, order_deadline`;

// 期限を過ぎた食事も、チャットの記録として返す。注文できるかは orderDeadline で決まる
export async function getChat(userId: string, locale: Locale): Promise<ChatEntry[]> {
  const sql = db();
  const messages = await sql<MessageRow[]>`
    select id, kind, body, payload, created_at
    from chat_messages where user_id = ${userId} order by id`;

  const groupIds = messages.flatMap((m) => (m.kind === "proposal" ? [m.payload.groupId] : []));
  const proposals = await sql<ProposalRow[]>`
    select distinct on (group_id) group_id, id as proposal_id, source, status,
      week_start::text as week_start, conditions
    from proposals where user_id = ${userId} and group_id = any(${groupIds}::uuid[])
    order by group_id, version desc`;
  const lines = await sql<LineRow[]>`
    select proposal_id, offer_id, price, score::float8 as score, reason
    from proposal_lines where proposal_id = any(${proposals.map((p) => p.proposalId)}::uuid[])`;

  const offerIds = new Set([
    ...lines.map((l) => l.offerId),
    ...messages.flatMap((m) => (m.kind === "items" ? m.payload.offerIds : [])),
  ]);
  const offers = await sql<Offer[]>`
    select ${offerColumns(locale)} from offer_details where id = any(${[...offerIds]}::uuid[])
    order by pickup_start, id`;

  const allergens = await sql<{ id: string; name: string }[]>`
    select id, coalesce(name_translations ->> ${locale}::text, name) as name
    from allergens order by sort`;
  const allergenNames = (ids: string[]) =>
    allergens.filter(({ id }) => ids.includes(id)).map(({ name }) => name);

  const offerById = new Map(offers.map((o) => [o.id, o]));
  const linesByProposal = Map.groupBy(lines, (l) => l.proposalId);
  const planByGroup = new Map(
    proposals.map(({ groupId, ...proposal }): [string, Plan] => {
      const found = new Map(linesByProposal.get(proposal.proposalId)?.map((l) => [l.offerId, l]));
      // お店が提供をやめた食事は offer_details に出ない。残りだけを見せ、足りない食数に数える
      const planLines = offers.flatMap((offer) => {
        const line = found.get(offer.id);
        return line ? [{ offer, price: line.price, score: line.score, reason: line.reason }] : [];
      });
      return [
        groupId,
        {
          ...proposal,
          lines: planLines,
          total: planLines.reduce((sum, l) => sum + l.price, 0),
          missing: wantedSlots(proposal.conditions).length - planLines.length,
        },
      ];
    }),
  );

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

// 候補を探す ---------------------------------------------------------------

/** 次の4週のうち、食べたい日がすべて埋まる最初の週。なければ、いちばん多く埋まる週 */
async function findWeek(
  prefs: Preferences,
  conditions: SearchConditions,
  now: Date,
): Promise<{ weekStart: DateString; offers: Offer[] }> {
  const firstMonday = addDays(mondayOf(jstDate(now)), 7);
  const candidates = await db()<Offer[]>`
    select ${offerColumns(DEFAULT_LOCALE)} from offer_details
    where area_id = ${prefs.areaId}
      and level = 4 -- 複数の品を組み合わせるまでは、1品で1食になるできたてだけを出す
      and method = ${prefs.freshMethod}
      and pickup_date >= ${firstMonday}::date
      and pickup_date < ${addDays(firstMonday, 7 * WEEKS_AHEAD)}::date
      and order_deadline > ${now}
      and remaining > 0
      and not allergens && ${prefs.excludedAllergens}::text[]
    order by pickup_start, id`;
  const byWeek = Map.groupBy(candidates, (o) => mondayOf(o.pickupDate));

  const slots = wantedSlots(conditions);
  let best = { weekStart: firstMonday, offers: [] as Offer[], filled: 0 };
  for (let i = 0; i < WEEKS_AHEAD; i++) {
    const weekStart = addDays(firstMonday, 7 * i);
    const offers = byWeek.get(weekStart) ?? [];
    const filled = slots.filter((slot) => offers.some((o) => inSlot(o, slot))).length;
    if (filled > best.filled) best = { weekStart, offers, filled };
  }
  return best;
}

// 結果の中身を作る ------------------------------------------------------------

function pickedFrom(lines: PlanLine[]): Picked {
  const meals = (["lunch", "dinner"] satisfies MealTime[]).filter((meal) =>
    lines.some((line) => line.offer.mealTime === meal),
  );
  return { count: lines.length, meals };
}

/** 足りない食数と理由。パネルで探したときだけ、ゆるめられる条件も伝える（おすすめでは増額をすすめない） */
function findShortage(
  source: Plan["source"],
  conditions: SearchConditions,
  offers: Offer[],
  missing: number,
): Shortage | null {
  if (missing === 0) return null;
  const slots = wantedSlots(conditions);
  const missingAt = (budget: number) => buildPlan({ ...conditions, budget }, offers).missing;

  // どの食事も1食の目安に収まる予算なら、これ以上増やしても結果は変わらない
  const enough = Math.max(0, ...offers.map((o) => o.price)) * slots.length;
  const maxSteps = Math.max(0, Math.ceil((enough - conditions.budget) / BUDGET_STEP));
  const unfillable = missingAt(conditions.budget + maxSteps * BUDGET_STEP);
  const overBudget = missing - unfillable;
  const noOffer = slots.filter((slot) => !offers.some((o) => inSlot(o, slot))).length;
  const noVariety = unfillable - noOffer;

  let extraBudget: number | null = null;
  if (overBudget > 0 && source === "panel") {
    let [low, high] = [0, maxSteps];
    while (high - low > 1) {
      const middle = Math.floor((low + high) / 2);
      if (missingAt(conditions.budget + middle * BUDGET_STEP) === unfillable) high = middle;
      else low = middle;
    }
    extraBudget = high * BUDGET_STEP;
  }
  return { missing, budget: conditions.budget, overBudget, extraBudget, noOffer, noVariety };
}

function findHint(conditions: SearchConditions, offers: Offer[]): ItemsHint {
  const cheapest = (c: SearchConditions) =>
    Math.min(...findItems({ ...c, budget: Infinity }, offers).map((o) => o.price));
  const price = cheapest(conditions);
  if (Number.isFinite(price)) return { type: "budget", price };
  const count = findItems({ ...conditions, kind: "any" }, offers).length;
  if (count > 0) return { type: "kind", count };
  return { type: "none" };
}

// 書く -------------------------------------------------------------------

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

/** 提案とチャットの1件を保存する。その週のおすすめがすでにあれば、何もしない */
async function addProposal(
  tx: TransactionSql,
  userId: string,
  now: Date,
  proposal: Pick<Plan, "source" | "weekStart" | "conditions" | "lines"> & {
    excluded: string[];
    shortage: Shortage | null;
  },
): Promise<void> {
  const { source, weekStart, conditions, lines, excluded, shortage } = proposal;
  const groupId = randomUUID();
  const [created] = await tx<{ id: string }[]>`
    insert into proposals (group_id, version, user_id, source, week_start, conditions, created_at)
    values (${groupId}, 1, ${userId}, ${source}, ${weekStart}::date, ${tx.json(conditions)}, ${now})
    on conflict do nothing
    returning id`;
  if (!created) return;
  await tx`insert into proposal_lines ${tx(
    lines.map(({ offer, price, score, reason }) => ({
      proposalId: created.id, offerId: offer.id, price, score, reason,
    })),
  )}`;
  await addMessage(tx, userId, now, {
    kind: "proposal",
    payload: { groupId, picked: pickedFrom(lines), excluded, shortage },
  });
}

/** 登録した好みで1週間分を組むときの条件 */
export function weeklyConditions(prefs: Preferences): SearchConditions {
  return {
    mode: "plan",
    lunchDays: prefs.lunchDays,
    dinnerDays: prefs.dinnerDays,
    budget: prefs.weeklyBudget,
    kind: "any",
    goal: prefs.nutritionGoal,
  };
}

/** その週のおすすめを、まだなければ1つだけ作る */
export async function ensureWeeklySuggestion(
  userId: string,
  prefs: Preferences,
  now = new Date(),
): Promise<void> {
  if (!prefs.suggestionsEnabled) return;
  const conditions = weeklyConditions(prefs);
  const { weekStart, offers } = await findWeek(prefs, conditions, now);
  const { lines, missing } = buildPlan(conditions, offers);
  if (lines.length === 0) return;
  const shortage = findShortage("suggestion", conditions, offers, missing);
  const excluded = prefs.excludedAllergens;
  await db().begin((tx) =>
    addProposal(tx, userId, now, {
      source: "suggestion", weekStart, conditions, lines, excluded, shortage,
    }),
  );
}

/** 操作パネルの条件で探し、結果を新しいカードとして足す。前の提案と登録した条件は変えない */
export async function searchByPanel(
  userId: string,
  prefs: Preferences,
  conditions: SearchConditions,
  now = new Date(),
): Promise<void> {
  const { weekStart, offers } = await findWeek(prefs, conditions, now);
  const excluded = prefs.excludedAllergens;
  const plan = conditions.mode === "plan" ? buildPlan(conditions, offers) : null;
  const items = plan ? [] : findItems(conditions, offers);

  await db().begin(async (tx) => {
    await addMessage(tx, userId, now, { kind: "request", payload: { conditions } });
    if (plan && plan.lines.length > 0) {
      const shortage = findShortage("panel", conditions, offers, plan.missing);
      await addProposal(tx, userId, now, {
        source: "panel", weekStart, conditions, lines: plan.lines, excluded, shortage,
      });
    } else if (items.length > 0) {
      const offerIds = items.map((o) => o.id);
      await addMessage(tx, userId, now, {
        kind: "items", payload: { conditions, weekStart, offerIds, excluded },
      });
    } else {
      const shortage = plan && findShortage("panel", conditions, offers, plan.missing);
      const hint = shortage ?? findHint(conditions, offers);
      await addMessage(tx, userId, now, { kind: "no-result", payload: { hint, excluded } });
    }
  });
}

/** 文章を保存し、操作パネルを案内する。文章の読み取り（生成AI）はあとで足す */
export async function sendText(userId: string, text: string): Promise<void> {
  const now = new Date();
  await db().begin(async (tx) => {
    await addMessage(tx, userId, now, { kind: "text", body: text });
    await addMessage(tx, userId, now, { kind: "guide" });
  });
}

/** 今週は見送る。本人の、まだ有効な提案だけを変える */
export async function dismissProposal(userId: string, proposalId: string): Promise<void> {
  await db()`
    update proposals set status = 'dismissed'
    where id = ${proposalId} and user_id = ${userId} and status = 'proposed'`;
}
