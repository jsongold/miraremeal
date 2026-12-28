import { addDays } from "./dates";
import type {
  Meal, MealSlot, MealTime, NutritionGoal, Offer, PanelConditions, PlanningRules, Priority, ReasonCode,
  SearchConditions, Weekday,
} from "./types";

// 献立を組むルール。同じ入力なら、必ず同じ結果になる。データベースも画面も使わない。

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const sum = (values: number[]) => values.reduce((total, v) => total + v, 0);
const average = (values: number[]) => sum(values) / values.length;

// 食べる日 ----------------------------------------------------------------

type Days = Pick<SearchConditions, "lunchDays" | "dinnerDays">;

/** その週の食べたい日と昼夜を、早い順に並べる */
export function wantedSlots({ lunchDays, dinnerDays }: Days, weekStart: string): MealSlot[] {
  return ([0, 1, 2, 3, 4, 5, 6] as const).flatMap((day: Weekday) =>
    (["lunch", "dinner"] satisfies MealTime[])
      .filter((mealTime) => (mealTime === "lunch" ? lunchDays : dinnerDays).includes(day))
      .map((mealTime) => ({ date: addDays(weekStart, day), mealTime })),
  );
}

export const sameSlot = (a: MealSlot, b: MealSlot) => a.date === b.date && a.mealTime === b.mealTime;

const eatingAt = ({ date, mealTime }: MealSlot) =>
  new Date(`${date}T${mealTime === "lunch" ? "12" : "19"}:00:00+09:00`);

/** その日に食べられるか。できたては当日、ほかは前の日までに受け取り、期限の中で食べる */
/** 選んだ品を、食事に入れる。1食分の品なら全体を、主菜や副菜なら同じ役割の品を替える */
export function withDish(dishes: Offer[], offer: Offer, candidates: Meal[]): Offer[] {
  if (offer.role === "set") return [offer];
  if (offer.role !== "main") {
    return dishes[0]?.role === "main" ? [...dishes.filter((d) => d.role !== offer.role), offer] : dishes;
  }
  if (dishes[0]?.role === "main") return [offer, ...dishes.slice(1)];
  return candidates.find((c) => c.dishes[0]!.id === offer.id)?.dishes ?? [offer];
}

export function canEat(offer: Offer, slot: MealSlot): boolean {
  if (offer.level === 4) return offer.pickupDate === slot.date && offer.mealTime === slot.mealTime;
  return offer.pickupDate < slot.date && eatingAt(slot) <= offer.consumeBy;
}

/** その週に使える品。できたて以外は、同じお店の1週間分を、週の前の1回でまとめて受け取る */
export function weekStock(offers: Offer[], weekStart: string): Offer[] {
  const stocked = offers.filter(
    (o) => o.level < 4 && o.pickupDate < weekStart && o.pickupDate >= addDays(weekStart, -7),
  );
  const lastDelivery = new Map<string, string>();
  for (const { providerId, pickupDate } of stocked) {
    if (pickupDate > (lastDelivery.get(providerId) ?? "")) lastDelivery.set(providerId, pickupDate);
  }
  return [
    ...stocked.filter((o) => o.pickupDate === lastDelivery.get(o.providerId)),
    ...offers.filter((o) => o.level === 4 && o.pickupDate >= weekStart && o.pickupDate < addDays(weekStart, 7)),
  ];
}

// 1食の性質 ---------------------------------------------------------------

export const mealPrice = ({ dishes }: Pick<Meal, "dishes">) => sum(dishes.map((d) => d.price));
/** 家での作業時間の合計（分） */
export const mealMinutes = ({ dishes }: Pick<Meal, "dishes">) => sum(dishes.map((d) => d.homeMinutes));

export function mealNutrition({ dishes }: Pick<Meal, "dishes">) {
  const total = (key: "kcal" | "protein" | "fat" | "carbs" | "salt") => sum(dishes.map((d) => d[key]));
  return {
    kcal: total("kcal"), protein: total("protein"), fat: total("fat"), carbs: total("carbs"), salt: total("salt"),
  };
}

/** 栄養の目標からの遠さ。小さいほど目標に近い */
function distanceFromGoal(meal: Pick<Meal, "dishes">, goal: NutritionGoal): number {
  const { kcal, protein, fat, carbs, salt } = mealNutrition(meal);
  if (goal === "protein") return -protein;
  if (goal === "salt") return salt;
  if (goal === "kcal") return kcal;
  // 日本人の食事摂取基準のエネルギー比率（%）から外れた幅の合計
  const energy = [protein * 4, fat * 9, carbs * 4] as const;
  const total = sum([...energy]);
  if (total === 0) return Infinity;
  const outside = (value: number, min: number, max: number) => {
    const percent = (value / total) * 100;
    return Math.max(min - percent, percent - max, 0);
  };
  return outside(energy[0], 13, 20) + outside(energy[1], 20, 30) + outside(energy[2], 50, 65);
}

const DAY = 24 * 60 * 60 * 1000;

/** 受け取った直後が 1、期限の日が 0 */
function freshness(offer: Offer, slot: MealSlot): number {
  const at = (date: string) => new Date(`${date}T00:00:00Z`).getTime();
  const held = (at(slot.date) - at(offer.pickupDate)) / DAY;
  const life = (offer.consumeBy.getTime() - offer.pickupStart.getTime()) / DAY;
  return held === 0 ? 1 : Math.max(0, 1 - held / life);
}

const isKind = (offer: Offer, kind: SearchConditions["kind"]) =>
  kind === "any" || offer.kind === kind || offer.cuisine === kind;
const matchesKind = (meal: Meal, kind: SearchConditions["kind"]) => meal.dishes[0] !== undefined && isKind(meal.dishes[0], kind);

/** 品質。味の評価はまだないので、食べる日の鮮度と、食べたいものとの一致で決める */
export function mealQuality(meal: Meal, { kind }: Pick<SearchConditions, "kind">): number {
  const fresh = Math.min(...meal.dishes.map((d) => freshness(d, meal)));
  return kind === "any" ? fresh : (fresh + Number(matchesKind(meal, kind))) / 2;
}

/** 主菜を選んだのに、主食がない */
export const lacksStaple = ({ dishes }: Pick<Meal, "dishes">) =>
  dishes[0]?.role === "main" && !dishes.some((d) => d.role === "staple");

/** 1食として成り立つ品の組み合わせか。1食分の品は1つだけ、主菜には副菜と主食を1つずつ足せる */
export function isMeal(dishes: Offer[]): boolean {
  const count = (role: Offer["role"]) => dishes.filter((d) => d.role === role).length;
  if (dishes[0]?.role === "set") return dishes.length === 1;
  return dishes[0]?.role === "main" && count("main") === 1 && count("set") === 0 && count("side") <= 1 && count("staple") <= 1;
}

// 採点 ------------------------------------------------------------------

export type RatedMeal = Meal & { price: number; score: number; reason: ReasonCode | null };

/** 候補の中での位置を 0〜1 にする。1 がいちばんよい */
function closenessIn(values: number[]): (value: number) => number {
  const finite = values.filter(Number.isFinite);
  const min = Math.min(...finite);
  const range = Math.max(...finite) - min;
  return (value) =>
    !Number.isFinite(value) ? 0 : range === 0 ? 1 : Math.min(1, Math.max(0, 1 - (value - min) / range));
}

/** 1食を100点で採点する関数を作る。点は、同じ週の候補（pool）の中での比べ方で決まる */
function createRater(pool: Meal[], conditions: SearchConditions, rules: PlanningRules) {
  const { kind, goal, priorities } = conditions;
  const { weights } = rules;
  // 小さいほどよい値
  const measures = {
    nutrition: (meal: Meal) => distanceFromGoal(meal, goal),
    price: mealPrice,
    quality: (meal: Meal) => -mealQuality(meal, conditions),
    ease: mealMinutes,
  };
  const closeness = {
    nutrition: closenessIn(pool.map(measures.nutrition)),
    price: closenessIn(pool.map(measures.price)),
    quality: closenessIn(pool.map(measures.quality)),
    ease: closenessIn(pool.map(measures.ease)),
  };
  const share = (priority: Priority) => (priorities.includes(priority) ? rules.priorityWeight : rules.normalWeight);
  const shares = share("price") + share("quality") + share("ease");
  const pointsOf = (meal: Meal): Record<ReasonCode, number> => {
    const tradeoff = (p: Priority) => (weights.tradeoff * share(p) / shares) * closeness[p](measures[p](meal));
    return {
      kind: matchesKind(meal, kind) ? weights.kind : 0,
      nutrition: weights.nutrition * closeness.nutrition(measures.nutrition(meal)),
      price: tradeoff("price"), quality: tradeoff("quality"), ease: tradeoff("ease"),
    };
  };
  const all = pool.map(pointsOf);
  const usual = (code: ReasonCode) => average(all.map((points) => points[code]));
  // 理由にするのは、利用者が選んだことだけ
  const reasons = (["nutrition", ...(kind === "any" ? [] : ["kind" as const]), ...priorities] satisfies ReasonCode[])
    .map((code) => ({ code, usual: usual(code) }));
  // 注文の記録がまだないので、過去の注文と、最近食べていないことは、全商品に中間の点を付ける
  const unknown = (weights.history + weights.novelty) / 2;

  return (meal: Meal): RatedMeal => {
    const points = pointsOf(meal);
    const best = reasons
      .map((r) => ({ code: r.code, above: points[r.code] - r.usual }))
      .filter((r) => r.above >= rules.minReasonPoints)
      .sort((a, b) => b.above - a.above)[0];
    const score = Math.round((sum(Object.values(points)) + unknown) * 10) / 10;
    return { ...meal, price: mealPrice(meal), score, reason: best?.code ?? null };
  };
}

const mealKey = (meal: Meal) => meal.dishes.map((d) => `${d.menuId}:${d.id}`).join(" ");

/** 点の高い順。同点なら、安い、作業時間が短い、商品番号が小さい順 */
const byScore = (a: RatedMeal, b: RatedMeal) =>
  b.score - a.score || a.price - b.price || mealMinutes(a) - mealMinutes(b) || byText(mealKey(a), mealKey(b));

/** 食べる日ごとに、組み合わせられる1食を点の高い順に並べる */
export function findCandidates(
  conditions: SearchConditions, stock: Offer[], slots: MealSlot[], rules: PlanningRules,
): { bySlot: RatedMeal[][]; rate: (meal: Meal) => RatedMeal } {
  const shortlist = (slot: MealSlot, dishes: Offer[]) => {
    const alone = dishes.map((dish) => ({ ...slot, dishes: [dish] }));
    if (alone.length === 0) return [];
    return alone.map(createRater(alone, conditions, rules)).sort(byScore)
      .slice(0, rules.shortlist).map((meal) => meal.dishes[0]!);
  };
  const meals = slots.map((slot): Meal[] => {
    const edible = stock.filter((offer) => canEat(offer, slot));
    const pick = (test: (offer: Offer) => boolean) => shortlist(slot, edible.filter(test));
    const complete = [
      ...pick((o) => o.role === "set" && o.level === 4), ...pick((o) => o.role === "set" && o.level < 4),
    ].map((dish) => [dish]);
    const sides = pick((o) => o.role === "side");
    const staples = pick((o) => o.role === "staple");
    // 主食が手に入る日は、主食も付ける
    const combined = pick((o) => o.role === "main").flatMap((main) =>
      sides.flatMap((side) =>
        staples.length > 0 ? staples.map((staple) => [main, side, staple]) : [[main, side]],
      ),
    );
    return [...complete, ...combined].map((dishes) => ({ ...slot, dishes }));
  });
  const rate = createRater(meals.flat(), conditions, rules);
  return { bySlot: meals.map((list) => list.map(rate).sort(byScore)), rate };
}

// 1週間の決まり --------------------------------------------------------------

/** 1週間に入れられない理由 */
export type Violation = "budget" | "providers" | "repeat" | "frozen" | "stock";

type Week<M extends Meal> = {
  meals: M[]; price: number; shipping: number; frozen: number;
  mains: string[]; providers: string[]; deliveries: string[]; used: string[];
};
const emptyWeek = <M extends Meal>(): Week<M> => ({
  meals: [], price: 0, shipping: 0, frozen: 0, mains: [], providers: [], deliveries: [], used: [],
});
export const weekTotal = (week: Pick<Week<Meal>, "price" | "shipping">) => week.price + week.shipping;

type Limits = Pick<PlanningRules, "maxProviders" | "maxFrozen"> & { budget: number };

/** 1食を足す。同じ主菜は週1回、お店の数、冷凍の回数、在庫、送料込みの予算を守れなければ、その理由を返す */
function addMeal<M extends Meal>(week: Week<M>, meal: M, limits: Limits): Week<M> | Violation {
  const main = meal.dishes[0]!.menuId;
  if (week.mains.includes(main)) return "repeat";
  let { price, shipping, providers, deliveries, used } = week;
  for (const dish of meal.dishes) {
    price += dish.price;
    if (!providers.includes(dish.providerId)) providers = [...providers, dish.providerId];
    // 同じお店から同じ日に届く分は、送料が1回
    const delivery = `${dish.providerId} ${dish.pickupDate}`;
    if (dish.method === "delivery" && !deliveries.includes(delivery)) {
      deliveries = [...deliveries, delivery];
      shipping += dish.shippingFee;
    }
    used = [...used, dish.id];
    if (used.filter((id) => id === dish.id).length > dish.remaining) return "stock";
  }
  if (providers.length > limits.maxProviders) return "providers";
  const frozen = week.frozen + Number(meal.dishes.some((d) => d.storageId === "frozen"));
  if (frozen > limits.maxFrozen) return "frozen";
  if (price + shipping > limits.budget) return "budget";
  return { meals: [...week.meals, meal], price, shipping, frozen, mains: [...week.mains, main], providers, deliveries, used };
}

/** 1週間分をまとめて確かめる */
export function checkWeek<M extends Meal>(meals: M[], limits: Limits): Week<M> | Violation {
  let week = emptyWeek<M>();
  for (const meal of meals) {
    const next = addMeal(week, meal, limits);
    if (typeof next === "string") return next;
    week = next;
  }
  return week;
}

/** 送料の合計。決まりに合わない週でも数える */
export function shippingOf(meals: Meal[]): number {
  const fees = new Map(
    meals.flatMap((m) => m.dishes).filter((d) => d.method === "delivery")
      .map((d) => [`${d.providerId} ${d.pickupDate}`, d.shippingFee]),
  );
  return sum([...fees.values()]);
}

// 1週間を組む ---------------------------------------------------------------

// 残す途中の組み合わせの数。多いほどよい献立が見つかるが、遅くなる
const KEEP_BEST = 16;
const KEEP_CHEAPEST = 8;
/** お店の組み合わせを全部ためすのは、この数のお店まで */
const MAX_PROVIDERS_TRIED = 8;

function combinations<T>(items: T[], size: number): T[][] {
  if (size === 0) return [[]];
  return items.flatMap((item, i) => combinations(items.slice(i + 1), size - 1).map((rest) => [item, ...rest]));
}

/** 残りの日の候補と予算から見て、あと何食まで増やせそうかを、多めに見積もる */
function mostPossible(rest: RatedMeal[][], left: number): number {
  const cheapest = rest.flatMap((list) => (list.length ? [Math.min(...list.map((m) => m.price))] : []))
    .sort((a, b) => a - b);
  let count = 0;
  for (const price of cheapest) {
    left -= price;
    if (left < 0) break;
    count++;
  }
  return count;
}

type Draft = Week<RatedMeal> & { score: number; possible: number };

const minutesOf = (week: Week<RatedMeal>) => sum(week.meals.map(mealMinutes));
/** 食数、点数の合計、安さ、作業時間、お店の少なさの順で比べる */
const byWeek = (a: Draft, b: Draft) =>
  b.possible - a.possible ||
  b.score - a.score ||
  weekTotal(a) - weekTotal(b) ||
  minutesOf(a) - minutesOf(b) ||
  a.providers.length - b.providers.length ||
  byText(a.meals.map(mealKey).join("/"), b.meals.map(mealKey).join("/"));
const byCost = (a: Draft, b: Draft) =>
  b.possible - a.possible || weekTotal(a) - weekTotal(b) || byWeek(a, b);

/** 早い日から順に1食ずつ足し、よい途中の組み合わせだけを残しながら進める */
function searchWeek(bySlot: RatedMeal[][], limits: Limits): Draft {
  let drafts: Draft[] = [{ ...emptyWeek<RatedMeal>(), score: 0, possible: 0 }];
  bySlot.forEach((meals, i) => {
    const rest = bySlot.slice(i + 1);
    const possibleByLeft = new Map<number, number>();
    const possible = (left: number) => {
      const known = possibleByLeft.get(left) ?? mostPossible(rest, left);
      possibleByLeft.set(left, known);
      return known;
    };
    const next = drafts.flatMap((draft) => {
      const grown = meals.flatMap((meal): Draft[] => {
        const week = addMeal(draft, meal, limits);
        if (typeof week === "string") return [];
        const score = Math.round((draft.score + meal.score) * 10) / 10;
        return [{ ...week, score, possible: 0 }];
      });
      return [...grown, draft];
    });
    for (const draft of next) draft.possible = draft.meals.length + possible(limits.budget - weekTotal(draft));
    const best = next.sort(byWeek).slice(0, KEEP_BEST);
    drafts = [...new Set([...best, ...next.sort(byCost).slice(0, KEEP_CHEAPEST)])];
  });
  return drafts.sort(byWeek)[0]!;
}

/** 主菜ごとに、いちばん点の高い組み合わせと、いちばん安い組み合わせだけを残す */
function perMain(meals: RatedMeal[]): RatedMeal[] {
  return [...Map.groupBy(meals, (m) => m.dishes[0]!.menuId).values()].flatMap((same) => {
    const cheapest = same.reduce((a, b) => (b.price < a.price ? b : a));
    return cheapest === same[0] ? [cheapest] : [same[0]!, cheapest];
  });
}

export type BuiltPlan = { meals: RatedMeal[]; shipping: number; missing: number };

/** 1週間の献立を組む。できるだけ多くの日を埋め、その中で点数の合計が高いものを選ぶ */
export function buildPlan(
  conditions: SearchConditions, offers: Offer[], weekStart: string, rules: PlanningRules,
): BuiltPlan {
  const slots = wantedSlots(conditions, weekStart);
  const maxPrice = (conditions.budget / slots.length) * rules.maxPriceRatio;
  const { bySlot } = findCandidates(conditions, weekStock(offers, weekStart), slots, rules);
  const affordable = bySlot.map((meals) => meals.filter((m) => m.price <= maxPrice));

  // お店の数に上限があるので、使うお店を先に決めてから組み、いちばんよい週を選ぶ
  const offered = Map.groupBy(
    affordable.flat().flatMap((meal) => meal.dishes.map((d) => ({ id: d.providerId, score: meal.score }))),
    (d) => d.id,
  );
  const providers = [...offered]
    .map(([id, dishes]) => ({ id, best: Math.max(...dishes.map((d) => d.score)) }))
    .sort((a, b) => b.best - a.best || byText(a.id, b.id))
    .slice(0, MAX_PROVIDERS_TRIED).map((p) => p.id);
  const limits = { ...rules, budget: conditions.budget };
  const best = combinations(providers, Math.min(rules.maxProviders, providers.length))
    .map((group) => searchWeek(
      affordable.map((meals) => perMain(meals.filter((m) => m.dishes.every((d) => group.includes(d.providerId))))),
      limits,
    ))
    .sort(byWeek)[0]!;
  return { meals: best.meals, shipping: best.shipping, missing: slots.length - best.meals.length };
}

// 調整する ----------------------------------------------------------------

/**
 * 安く、質を上げる、手間を減らす。選んだ要素がいちばんよくなるように、1食だけを替える。
 * candidates は meals と同じ並び。替えない食事の候補は、空にして渡す。
 * ほかの条件を守って替えられる食事がなければ null。
 */
export function tuneWeek<M extends Meal>(
  meals: Meal[], candidates: M[][], by: Priority, conditions: Pick<SearchConditions, "kind" | "budget">,
  rules: Pick<PlanningRules, "maxProviders" | "maxFrozen">,
): { index: number; meal: M } | null {
  const before = sum(meals.map(mealPrice)) + shippingOf(meals);
  const limits = { ...rules, budget: conditions.budget };
  let best: { index: number; meal: M; gain: number } | null = null;
  meals.forEach((current, index) => {
    for (const meal of candidates[index] ?? []) {
      const quickGain =
        by === "ease" ? mealMinutes(current) - mealMinutes(meal)
        : by === "quality" ? mealQuality(meal, conditions) - mealQuality(current, conditions)
        : null;
      if (quickGain !== null && quickGain <= (best?.gain ?? 1e-9)) continue;
      const week = checkWeek<Meal>(meals.with(index, meal), limits);
      if (typeof week === "string") continue;
      const gain = quickGain ?? before - weekTotal(week);
      // 同じよさなら、早い日の、点の高い候補を残す
      if (gain > (best?.gain ?? 0) + 1e-9) best = { index, meal, gain };
    }
  });
  return best;
}

// 商品を探す ----------------------------------------------------------------

/**
 * 条件に合う商品を、料理ごとに1つだけ、栄養の目標に近い順に並べる。
 * 重視するものを選んでいれば、その点も足す。副菜と主食は、1食分の品と主菜のあとに出す。
 */
export function findItems(
  conditions: PanelConditions,
  offers: Offer[],
  weekStart: string,
  { weights }: Pick<PlanningRules, "weights">,
): Offer[] {
  const slots = wantedSlots(conditions, weekStart);
  const earliest = new Map<string, Meal>();
  for (const offer of offers) {
    if (offer.price > conditions.budget || !isKind(offer, conditions.kind)) continue;
    const slot = slots.find((s) => canEat(offer, s));
    if (!slot) continue;
    const found = earliest.get(offer.menuId)?.dishes[0];
    if (!found || offer.pickupStart < found.pickupStart) earliest.set(offer.menuId, { ...slot, dishes: [offer] });
  }
  const meals = [...earliest.values()];
  const closeness = (measure: (meal: Meal) => number) => {
    const close = closenessIn(meals.map(measure));
    return (meal: Meal) => close(measure(meal));
  };
  const nutrition = closeness((meal) => distanceFromGoal(meal, conditions.goal));
  const tradeoffs = {
    price: closeness(mealPrice),
    quality: closeness((meal) => -mealQuality(meal, { kind: "any" })),
    ease: closeness(mealMinutes),
  };
  const { priorities } = conditions;
  const score = (meal: Meal) =>
    weights.nutrition * nutrition(meal) +
    (priorities.length > 0 ? weights.tradeoff * average(priorities.map((p) => tradeoffs[p](meal))) : 0);
  const isExtra = (offer: Offer) => Number(offer.role === "side" || offer.role === "staple");
  return meals
    .map((meal) => ({ offer: meal.dishes[0]!, score: score(meal) }))
    .sort((a, b) =>
      isExtra(a.offer) - isExtra(b.offer) || b.score - a.score || a.offer.price - b.offer.price
      || byText(a.offer.menuId, b.offer.menuId))
    .map(({ offer }) => offer);
}
