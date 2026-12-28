import "server-only";
import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { addDays, jstDate, mondayOf } from "./dates";
import { db } from "./db";
import { DEFAULT_LOCALE, type Locale } from "./i18n/locales";
import { findOffers, getOffers } from "./offers";
import { buildPlan, type BuiltPlan, findCandidates, findItems, wantedSlots, weekStock } from "./planner";
import { getPlans, insertProposal } from "./proposals";
import { getPlanningRules } from "./settings";
import type {
  ChatEntry, DateString, ItemsHint, MealTime, Offer, PanelConditions, Picked, Plan, PlanMeal, PlanningRules,
  Preferences, SearchConditions, Shortage,
} from "./types";

const WEEKS_AHEAD = 4;
const BUDGET_STEP = 100;

// 読む -------------------------------------------------------------------

// 保存する1件。文章があるのは、利用者が書いたものだけ。excluded はアレルゲンの id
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

// 期限を過ぎた食事も、チャットの記録として返す。注文できるかは orderDeadline で決まる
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

// 候補を探す ---------------------------------------------------------------

/** 次の4週のうち、食べたい日がすべて埋まる最初の週。なければ、いちばん多く埋まる週 */
async function findWeek(
  prefs: Preferences,
  conditions: SearchConditions,
  now: Date,
  rules: PlanningRules,
): Promise<{ weekStart: DateString; offers: Offer[] }> {
  const firstMonday = addDays(mondayOf(jstDate(now)), 7);
  const until = addDays(firstMonday, 7 * WEEKS_AHEAD);
  const found = await findOffers(prefs, conditions, addDays(firstMonday, -7), until, now, DEFAULT_LOCALE);
  // 商品として1つずつ探すときは、まだ、できたてだけを出す
  const offers = conditions.mode === "items" ? found.filter((o) => o.level === 4) : found;

  let best = { weekStart: firstMonday, offers: weekStock(offers, firstMonday), filled: 0 };
  for (let i = 0; i < WEEKS_AHEAD; i++) {
    const weekStart = addDays(firstMonday, 7 * i);
    const stock = weekStock(offers, weekStart);
    const slots = wantedSlots(conditions, weekStart);
    const filled = findCandidates(conditions, stock, slots, rules).bySlot.filter((meals) => meals.length > 0).length;
    if (filled > best.filled) best = { weekStart, offers: stock, filled };
    if (best.filled === slots.length) break;
  }
  return best;
}

// 結果の中身を作る ------------------------------------------------------------

function pickedFrom(meals: Pick<PlanMeal, "mealTime">[]): Picked {
  const times = (["lunch", "dinner"] satisfies MealTime[]).filter((time) => meals.some((m) => m.mealTime === time));
  return { count: meals.length, meals: times };
}

/** 足りない食数と理由。パネルで探したときだけ、ゆるめられる条件も伝える（おすすめでは増額をすすめない） */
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

  // いちばん高い食事と送料を毎回払える予算なら、これ以上増やしても結果は変わらない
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

function findHint(conditions: PanelConditions, offers: Offer[]): ItemsHint {
  const cheapest = (c: PanelConditions) =>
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

/** パネルの条件に、登録した好みから、手間の上限、重視するもの、受け取り方を足す */
const withPreferences = (conditions: PanelConditions, prefs: Preferences): SearchConditions => ({
  ...conditions, maxEffort: prefs.maxEffort, priorities: prefs.priorities, freshMethod: prefs.freshMethod,
});

/** 登録した好みで1週間分を組むときの条件 */
export function weeklyConditions(prefs: Preferences): PanelConditions {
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
  const conditions = withPreferences(weeklyConditions(prefs), prefs);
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

/** 操作パネルの条件で探し、結果を新しいカードとして足す。前の提案と登録した条件は変えない */
export async function searchByPanel(
  userId: string,
  prefs: Preferences,
  panel: PanelConditions,
  now = new Date(),
): Promise<void> {
  const conditions = withPreferences(panel, prefs);
  const rules = await getPlanningRules();
  const { weekStart, offers } = await findWeek(prefs, conditions, now, rules);
  const excluded = prefs.excludedAllergens;
  const plan = panel.mode === "plan" ? buildPlan(conditions, offers, weekStart, rules) : null;
  const items = plan ? [] : findItems(panel, offers);
  const shortage = plan && findShortage("panel", conditions, offers, weekStart, rules, plan.missing);

  await db().begin(async (tx) => {
    await addMessage(tx, userId, now, { kind: "request", payload: { conditions: panel } });
    if (plan && plan.meals.length > 0) {
      await addProposal(tx, userId, now, { source: "panel", weekStart, conditions, plan, excluded, shortage });
    } else if (items.length > 0) {
      const offerIds = items.map((o) => o.id);
      await addMessage(tx, userId, now, {
        kind: "items", payload: { conditions: panel, weekStart, offerIds, excluded },
      });
    } else {
      const hint = shortage ?? findHint(panel, offers);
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
