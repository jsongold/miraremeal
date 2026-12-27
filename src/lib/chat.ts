import "server-only";
import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { addDays, dateWithDay, jstDate, mondayOf, weekdayRange } from "./dates";
import { db } from "./db";
import { KIND_NAMES, yen } from "./labels";
import { buildPlan, findItems, inSlot, wantedSlots } from "./planner";
import type {
  ChatEntry, DateString, NutritionGoal, Offer, Plan, PlanLine, Preferences, SearchConditions,
} from "./types";

const WEEKS_AHEAD = 4;
const BUDGET_STEP = 100;

// 読む -------------------------------------------------------------------

type MessageRow = { id: string; role: "user" | "system"; body: string; createdAt: Date } & (
  | { kind: "text" | "guide" }
  | { kind: "proposal"; payload: { groupId: string } }
  | {
      kind: "items";
      payload: { conditions: SearchConditions; weekStart: DateString; offerIds: string[] };
    }
);
type ProposalRow = Omit<Plan, "lines" | "total" | "missing"> & { groupId: string };
type LineRow = Omit<PlanLine, "offer"> & { proposalId: string; offerId: string };

const offerColumns = () => db()`
  id, menu_id, name, kind, price, image, kcal, protein, fat, carbs, salt, allergens,
  provider_id, provider_name, pickup_date::text as pickup_date, meal_time,
  pickup_start, pickup_end, consume_by, order_deadline`;

// 期限を過ぎた食事も、チャットの記録として返す。注文できるかは orderDeadline で決まる
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function getChat(userId: string, _now?: Date): Promise<ChatEntry[]> {
  const sql = db();
  const messages = await sql<MessageRow[]>`
    select id, role, kind, body, payload, created_at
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
    select ${offerColumns()} from offer_details where id = any(${[...offerIds]}::uuid[])
    order by pickup_start, id`;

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
    const base = { id: m.id, role: m.role, body: m.body, createdAt: m.createdAt };
    if (m.kind === "proposal") {
      const plan = planByGroup.get(m.payload.groupId);
      return plan ? [{ ...base, kind: "proposal", plan }] : [];
    }
    if (m.kind === "items") {
      const { conditions, weekStart, offerIds } = m.payload;
      const found = offerIds.flatMap((id) => offerById.get(id) ?? []);
      return [{ ...base, kind: "items", results: { conditions, weekStart, offers: found } }];
    }
    return [{ ...base, kind: m.kind }];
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
    select ${offerColumns()} from offer_details
    where area_id = ${prefs.areaId}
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

// 文章を作る ---------------------------------------------------------------

const GOAL_PHRASES: Record<NutritionGoal, string> = {
  balance: "栄養バランス重視",
  protein: "たんぱく質多め",
  salt: "塩分少なめ",
  kcal: "カロリー控えめ",
};

/** 月〜金の昼、1週間4,500円まで、魚、塩分少なめで献立をさがす */
function requestText({ mode, lunchDays, dinnerDays, budget, kind, goal }: SearchConditions): string {
  const days = [
    ...(lunchDays.length ? [`${weekdayRange(lunchDays)}の昼`] : []),
    ...(dinnerDays.length ? [`${weekdayRange(dinnerDays)}の夜`] : []),
  ].join("と");
  const parts = [
    days,
    `${mode === "plan" ? "1週間" : "1食"}${yen(budget)}まで`,
    kind === "any" ? "" : KIND_NAMES[kind],
    GOAL_PHRASES[goal],
  ];
  return `${parts.filter(Boolean).join("、")}で${mode === "plan" ? "献立" : "商品"}をさがす`;
}

async function excludedText(prefs: Preferences): Promise<string> {
  const rows = await db()<{ name: string }[]>`
    select name from allergens where id = any(${prefs.excludedAllergens}::text[]) order by sort`;
  return rows.length ? `${rows.map((r) => r.name).join("、")}を除いています。` : "";
}

function planText(weekStart: DateString, conditions: SearchConditions, lines: PlanLine[]): string {
  const meals = [
    ...(lines.some((l) => l.offer.mealTime === "lunch") ? ["昼ごはん"] : []),
    ...(lines.some((l) => l.offer.mealTime === "dinner") ? ["夜ごはん"] : []),
  ].join("と");
  return `${dateWithDay(weekStart)}からの週の${meals}を${lines.length}食選びました。予算の${yen(conditions.budget)}以内です。`;
}

/** 足りない食数と理由。パネルで探したときだけ、ゆるめられる条件も伝える（おすすめでは増額をすすめない） */
function shortageText(
  source: Plan["source"],
  conditions: SearchConditions,
  offers: Offer[],
  missing: number,
): string {
  if (missing === 0) return "";
  const slots = wantedSlots(conditions);
  const missingAt = (budget: number) => buildPlan({ ...conditions, budget }, offers).missing;

  // どの食事も1食の目安に収まる予算なら、これ以上増やしても結果は変わらない
  const enough = Math.max(0, ...offers.map((o) => o.price)) * slots.length;
  const maxSteps = Math.max(0, Math.ceil((enough - conditions.budget) / BUDGET_STEP));
  const unfillable = missingAt(conditions.budget + maxSteps * BUDGET_STEP);
  const overBudget = missing - unfillable;
  const noOffer = slots.filter((slot) => !offers.some((o) => inSlot(o, slot))).length;
  const noVariety = unfillable - noOffer;

  const sentences = [`${missing}食分が足りません。`];
  if (overBudget > 0 && source === "suggestion") {
    sentences.push(`${overBudget}食分は、予算に収まる食事がありません。`);
  } else if (overBudget > 0) {
    let [low, high] = [0, maxSteps];
    while (high - low > 1) {
      const middle = Math.floor((low + high) / 2);
      if (missingAt(conditions.budget + middle * BUDGET_STEP) === unfillable) high = middle;
      else low = middle;
    }
    const extra = high * BUDGET_STEP;
    sentences.push(
      `予算をあと${yen(extra)}増やして${yen(conditions.budget + extra)}にすると、${overBudget}食増やせます。`,
    );
  }
  if (noOffer > 0) sentences.push(`${noOffer}食分は、受け取れる食事がありません。`);
  if (noVariety > 0) {
    sentences.push(
      `${noVariety}食分は、料理の種類が足りません（同じ料理は週1回、同じお店は週2回までにしています）。`,
    );
  }
  return sentences.join("");
}

function noItemsText(conditions: SearchConditions, offers: Offer[]): string {
  const cheapest = (c: SearchConditions) =>
    Math.min(...findItems({ ...c, budget: Infinity }, offers).map((o) => o.price));
  const price = cheapest(conditions);
  if (Number.isFinite(price)) return `1食の予算を${yen(price)}にすると見つかります。`;
  const others = findItems({ ...conditions, kind: "any" }, offers).length;
  if (others > 0) return `食べたいものを「${KIND_NAMES.any}」にすると、${others}件見つかります。`;
  return "選んだ日に受け取れて、条件に合う食事が出ていません。";
}

// 書く -------------------------------------------------------------------

type NewMessage = { role: "user" | "system"; kind: ChatEntry["kind"]; body: string };

async function addMessage(
  tx: TransactionSql,
  userId: string,
  now: Date,
  { role, kind, body }: NewMessage,
  payload: Extract<MessageRow, { payload: unknown }>["payload"] | Record<string, never> = {},
): Promise<void> {
  await tx`
    insert into chat_messages (user_id, role, kind, body, payload, created_at)
    values (${userId}, ${role}, ${kind}, ${body}, ${tx.json(payload)}, ${now})`;
}

/** 提案とチャットの1件を保存する。その週のおすすめがすでにあれば、何もしない */
async function addProposal(
  tx: TransactionSql,
  userId: string,
  now: Date,
  proposal: Pick<Plan, "source" | "weekStart" | "conditions" | "lines"> & { body: string },
): Promise<void> {
  const { source, weekStart, conditions, lines, body } = proposal;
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
  await addMessage(tx, userId, now, { role: "system", kind: "proposal", body }, { groupId });
}

/** その週のおすすめを、まだなければ1つだけ作る */
export async function ensureWeeklySuggestion(
  userId: string,
  prefs: Preferences,
  now = new Date(),
): Promise<void> {
  if (!prefs.suggestionsEnabled) return;
  const conditions: SearchConditions = {
    mode: "plan",
    lunchDays: prefs.lunchDays,
    dinnerDays: prefs.dinnerDays,
    budget: prefs.weeklyBudget,
    kind: "any",
    goal: prefs.nutritionGoal,
  };
  const { weekStart, offers } = await findWeek(prefs, conditions, now);
  const { lines, missing } = buildPlan(conditions, offers);
  if (lines.length === 0) return;
  const body =
    planText(weekStart, conditions, lines) +
    (await excludedText(prefs)) +
    shortageText("suggestion", conditions, offers, missing);
  await db().begin((tx) =>
    addProposal(tx, userId, now, { source: "suggestion", weekStart, conditions, lines, body }),
  );
}

/** 操作パネルの条件で探し、結果を新しいカードとして足す。前の提案と登録した条件は変えない */
export async function searchByPanel(
  userId: string,
  prefs: Preferences,
  conditions: SearchConditions,
  now = new Date(),
): Promise<void> {
  const [{ weekStart, offers }, excluded] = await Promise.all([
    findWeek(prefs, conditions, now),
    excludedText(prefs),
  ]);
  const plan = conditions.mode === "plan" ? buildPlan(conditions, offers) : null;
  const items = plan ? [] : findItems(conditions, offers);

  await db().begin(async (tx) => {
    await addMessage(tx, userId, now, { role: "user", kind: "text", body: requestText(conditions) });
    if (plan && plan.lines.length > 0) {
      const shortage = shortageText("panel", conditions, offers, plan.missing);
      const body = planText(weekStart, conditions, plan.lines) + excluded + shortage;
      await addProposal(tx, userId, now, {
        source: "panel", weekStart, conditions, lines: plan.lines, body,
      });
    } else if (items.length > 0) {
      const body = `${dateWithDay(weekStart)}からの週に、条件に合う食事が${items.length}件ありました。${excluded}`;
      const offerIds = items.map((o) => o.id);
      await addMessage(
        tx, userId, now, { role: "system", kind: "items", body }, { conditions, weekStart, offerIds },
      );
    } else {
      const reason = plan
        ? shortageText("panel", conditions, offers, plan.missing)
        : noItemsText(conditions, offers);
      const body = `条件に合う食事が見つかりませんでした。${excluded}${reason}`;
      await addMessage(tx, userId, now, { role: "system", kind: "text", body });
    }
  });
}

/** 文章を保存し、操作パネルを案内する。文章の読み取り（生成AI）はあとで足す */
export async function sendText(userId: string, text: string): Promise<void> {
  const now = new Date();
  await db().begin(async (tx) => {
    await addMessage(tx, userId, now, { role: "user", kind: "text", body: text });
    await addMessage(tx, userId, now, {
      role: "system",
      kind: "guide",
      body: "文章での依頼は、まだ読み取れません。操作パネルで条件を選ぶと、献立や商品をさがせます。",
    });
  });
}

/** 今週は見送る。本人の、まだ有効な提案だけを変える */
export async function dismissProposal(userId: string, proposalId: string): Promise<void> {
  await db()`
    update proposals set status = 'dismissed'
    where id = ${proposalId} and user_id = ${userId} and status = 'proposed'`;
}
