import { weekdayOf } from "./dates";
import type { MealTime, NutritionGoal, Offer, PlanLine, SearchConditions, Weekday } from "./types";

// 献立を組むルール。同じ入力なら、必ず同じ結果になる。

const KIND_POINTS = 40;
const NUTRITION_POINTS = 20;
// 「過去の注文」20点と「最近食べていないこと」20点。注文の記録がまだないので、全商品に中間の点を付ける
const HISTORY_AND_NOVELTY_SCORE = 20;

const MAX_PER_PROVIDER = 2;
const MAX_PRICE_RATIO = 1.5;
/** 候補の平均をこの点数以上うわまわる項目だけを、選んだ理由として見せる */
const MIN_REASON_POINTS = 3;

const KIND_REASONS = {
  meat: "肉の希望に合う",
  fish: "魚の希望に合う",
  vegetable: "野菜の希望に合う",
} as const;
const GOAL_REASONS: Record<NutritionGoal, string> = {
  balance: "栄養が目安に近い",
  protein: "たんぱく質が多め",
  salt: "塩分が少なめ",
  kcal: "カロリーが控えめ",
};

export type Slot = { day: Weekday; mealTime: MealTime };
type Days = Pick<SearchConditions, "lunchDays" | "dinnerDays">;

/** 食べたい日と昼夜の組み合わせを、早い順に並べる */
export function wantedSlots({ lunchDays, dinnerDays }: Days): Slot[] {
  return ([0, 1, 2, 3, 4, 5, 6] as const).flatMap((day) => [
    ...(lunchDays.includes(day) ? [{ day, mealTime: "lunch" as const }] : []),
    ...(dinnerDays.includes(day) ? [{ day, mealTime: "dinner" as const }] : []),
  ]);
}

export function inSlot(offer: Offer, slot: Slot): boolean {
  return offer.mealTime === slot.mealTime && weekdayOf(offer.pickupDate) === slot.day;
}

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const average = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

/** 栄養の目標からの遠さ。小さいほど目標に近い */
function distanceFromGoal(offer: Offer, goal: NutritionGoal): number {
  if (goal === "protein") return -offer.protein;
  if (goal === "salt") return offer.salt;
  if (goal === "kcal") return offer.kcal;
  // 日本人の食事摂取基準のエネルギー比率（%）から外れた幅の合計
  const energy = [offer.protein * 4, offer.fat * 9, offer.carbs * 4] as const;
  const total = energy[0] + energy[1] + energy[2];
  if (total === 0) return Infinity;
  const outside = (value: number, min: number, max: number) => {
    const percent = (value / total) * 100;
    return Math.max(min - percent, percent - max, 0);
  };
  return outside(energy[0], 13, 20) + outside(energy[1], 20, 30) + outside(energy[2], 50, 65);
}

type Scored = { offer: Offer; score: number; reason: string | null };

function scoreAll(offers: Offer[], { kind, goal }: SearchConditions): Scored[] {
  const distances = offers.map((offer) => distanceFromGoal(offer, goal));
  const finite = distances.filter(Number.isFinite);
  const min = Math.min(...finite);
  const range = Math.max(...finite) - min;
  const parts = offers.map((offer, i) => {
    const distance = distances[i]!;
    const closeness = !Number.isFinite(distance) ? 0 : range === 0 ? 1 : 1 - (distance - min) / range;
    return {
      kind: kind === "any" || offer.kind === kind ? KIND_POINTS : 0,
      nutrition: closeness * NUTRITION_POINTS,
    };
  });
  const kindAverage = average(parts.map((p) => p.kind));
  const nutritionAverage = average(parts.map((p) => p.nutrition));

  return offers.map((offer, i) => {
    const part = parts[i]!;
    const reasons = [
      { points: part.nutrition - nutritionAverage, text: GOAL_REASONS[goal] },
      ...(kind === "any" ? [] : [{ points: part.kind - kindAverage, text: KIND_REASONS[kind] }]),
    ]
      .filter((r) => r.points >= MIN_REASON_POINTS)
      .sort((a, b) => b.points - a.points);
    const score = part.kind + part.nutrition + HISTORY_AND_NOVELTY_SCORE;
    return { offer, score: Math.round(score * 10) / 10, reason: reasons[0]?.text ?? null };
  });
}

type Edge = { to: string; back: Edge; free: number; cost: number };

/**
 * 残りの日を、同じ料理は1回、同じお店は2回、予算以内という決まりの中で、最大何食まで埋められるか。
 * 日 → 料理 → お店 の順に流す最小費用流で、1食ずつ安く増やしながら数える。
 */
function maxFillable(slots: Offer[][], picked: Offer[], budget: number): number {
  const graph = new Map<string, Edge[]>();
  const edgesOf = (node: string) => {
    const edges = graph.get(node) ?? [];
    graph.set(node, edges);
    return edges;
  };
  const connect = (from: string, to: string, free: number, cost: number) => {
    const edge = { to, free, cost } as Edge;
    edge.back = { to: from, free: 0, cost: -cost, back: edge };
    edgesOf(from).push(edge);
    edgesOf(to).push(edge.back);
  };

  const pickedMenus = new Set(picked.map((o) => o.menuId));
  const connected = new Set<string>();
  slots.forEach((offers, i) => {
    connect("start", `slot:${i}`, 1, 0);
    for (const { menuId, providerId, price } of offers) {
      if (pickedMenus.has(menuId)) continue;
      connect(`slot:${i}`, `menu:${menuId}`, 1, price);
      if (!connected.has(menuId)) connect(`menu:${menuId}`, `provider:${providerId}`, 1, 0);
      if (!connected.has(providerId)) {
        const used = picked.filter((o) => o.providerId === providerId).length;
        connect(`provider:${providerId}`, "end", MAX_PER_PROVIDER - used, 0);
      }
      connected.add(menuId).add(providerId);
    }
  });

  let left = budget;
  for (let count = 0; ; count++) {
    const cost = new Map([["start", 0]]);
    const via = new Map<string, Edge>();
    const queue = ["start"];
    for (let node = queue.shift(); node !== undefined; node = queue.shift()) {
      for (const edge of edgesOf(node)) {
        const next = cost.get(node)! + edge.cost;
        if (edge.free <= 0 || next >= (cost.get(edge.to) ?? Infinity)) continue;
        cost.set(edge.to, next);
        via.set(edge.to, edge);
        if (!queue.includes(edge.to)) queue.push(edge.to);
      }
    }
    const added = cost.get("end");
    if (added === undefined || added > left) return count;
    left -= added;
    for (let edge = via.get("end"); edge; edge = via.get(edge.back.to)) {
      edge.free -= 1;
      edge.back.free += 1;
    }
  }
}

/** 1週間分の候補から献立を組む。早い日から順に、残りの日も埋められる範囲で点の高い食事を選ぶ */
export function buildPlan(
  conditions: SearchConditions,
  offers: Offer[],
): { lines: PlanLine[]; missing: number } {
  const slots = wantedSlots(conditions);
  const maxPrice = (conditions.budget / slots.length) * MAX_PRICE_RATIO;
  const candidates = scoreAll(
    offers.filter((o) => o.price <= maxPrice && slots.some((slot) => inSlot(o, slot))),
    conditions,
  ).sort(
    (a, b) =>
      b.score - a.score ||
      a.offer.price - b.offer.price ||
      byText(a.offer.menuId, b.offer.menuId) ||
      byText(a.offer.id, b.offer.id),
  );
  const bySlot = slots.map((slot) => candidates.filter((c) => inSlot(c.offer, slot)));
  const offersBySlot = bySlot.map((slot) => slot.map((c) => c.offer));

  const lines: PlanLine[] = [];
  let left = conditions.budget;
  let fillable = maxFillable(offersBySlot, [], left);
  bySlot.forEach((slotCandidates, i) => {
    const picked = lines.map((line) => line.offer);
    const choice = slotCandidates.find(
      ({ offer }) =>
        offer.price <= left &&
        picked.every((o) => o.menuId !== offer.menuId) &&
        picked.filter((o) => o.providerId === offer.providerId).length < MAX_PER_PROVIDER &&
        1 + maxFillable(offersBySlot.slice(i + 1), [...picked, offer], left - offer.price) === fillable,
    );
    if (!choice) return;
    lines.push({ ...choice, price: choice.offer.price });
    left -= choice.offer.price;
    fillable -= 1;
  });
  return { lines, missing: slots.length - lines.length };
}

/** 条件に合う商品を、料理ごとに1件（いちばん早い受取）にして、栄養の目標に近い順に並べる */
export function findItems(conditions: SearchConditions, offers: Offer[]): Offer[] {
  const slots = wantedSlots(conditions);
  const earliest = new Map<string, Offer>();
  for (const offer of offers) {
    if (offer.price > conditions.budget) continue;
    if (conditions.kind !== "any" && offer.kind !== conditions.kind) continue;
    if (!slots.some((slot) => inSlot(offer, slot))) continue;
    const found = earliest.get(offer.menuId);
    if (!found || offer.pickupStart < found.pickupStart) earliest.set(offer.menuId, offer);
  }
  const distance = (offer: Offer) => distanceFromGoal(offer, conditions.goal);
  return [...earliest.values()].sort((a, b) => {
    const [x, y] = [distance(a), distance(b)];
    return (x === y ? 0 : x - y) || a.price - b.price || byText(a.menuId, b.menuId);
  });
}
