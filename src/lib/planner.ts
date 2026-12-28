import { addDays } from "./dates";
import type {
  Meal, MealSlot, MealTime, NutritionGoal, Offer, PanelConditions, PlanDiff, PlanningRules, Priority, ReasonCode,
  SearchConditions, Taste, Weekday,
} from "./types";

// The rules for building a meal plan. The same input always gives the same result. Uses no database and no UI.

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const sum = (values: number[]) => values.reduce((total, v) => total + v, 0);
const average = (values: number[]) => sum(values) / values.length;

// Days to eat --------------------------------------------------------------

type Days = Pick<SearchConditions, "lunchDays" | "dinnerDays">;

/** The wanted days and mealtimes of the week, earliest first */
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

/** Whether it can be eaten in the slot. Fresh meals on the day itself, others received by the day before and within their date */
/** Puts the chosen dish into the meal. A full meal replaces everything, a main or side replaces the dish with the same role */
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

/** What can be used in the week. Except for fresh meals, each shop delivers the whole week once, before it starts */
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

// Properties of a meal -----------------------------------------------------

export const mealPrice = ({ dishes }: Pick<Meal, "dishes">) => sum(dishes.map((d) => d.price));
/** Total work at home in minutes */
export const mealMinutes = ({ dishes }: Pick<Meal, "dishes">) => sum(dishes.map((d) => d.homeMinutes));

export function mealNutrition({ dishes }: Pick<Meal, "dishes">) {
  const total = (key: "kcal" | "protein" | "fat" | "carbs" | "salt") => sum(dishes.map((d) => d[key]));
  return {
    kcal: total("kcal"), protein: total("protein"), fat: total("fat"), carbs: total("carbs"), salt: total("salt"),
  };
}

/** Distance from the nutrition goal. Smaller is closer */
function distanceFromGoal(meal: Pick<Meal, "dishes">, goal: NutritionGoal): number {
  const { kcal, protein, fat, carbs, salt } = mealNutrition(meal);
  if (goal === "protein") return -protein;
  if (goal === "salt") return salt;
  if (goal === "kcal") return kcal;
  // How far the energy shares (%) fall outside the Dietary Reference Intakes for Japanese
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

/** 1 right after receiving, 0 on the last day */
function freshness(offer: Offer, slot: MealSlot): number {
  const at = (date: string) => new Date(`${date}T00:00:00Z`).getTime();
  const held = (at(slot.date) - at(offer.pickupDate)) / DAY;
  const life = (offer.consumeBy.getTime() - offer.pickupStart.getTime()) / DAY;
  // A moved meal may be before the day it is received
  return held <= 0 ? 1 : Math.max(0, 1 - held / life);
}

const isKind = (offer: Offer, kind: SearchConditions["kind"]) =>
  kind === "any" || offer.kind === kind || offer.cuisine === kind;
const matchesKind = (meal: Meal, kind: SearchConditions["kind"]) => meal.dishes[0] !== undefined && isKind(meal.dishes[0], kind);

/** Quality. There are no taste ratings yet, so it is freshness on the day plus a match with the wanted food */
export function mealQuality(meal: Meal, { kind }: Pick<SearchConditions, "kind">): number {
  const fresh = Math.min(...meal.dishes.map((d) => freshness(d, meal)));
  return kind === "any" ? fresh : (fresh + Number(matchesKind(meal, kind))) / 2;
}

/** Has a main dish but no staple */
export const lacksStaple = ({ dishes }: Pick<Meal, "dishes">) =>
  dishes[0]?.role === "main" && !dishes.some((d) => d.role === "staple");

/** Whether the dishes make a meal: one full meal alone, or a main with at most one side and one staple */
export function isMeal(dishes: Offer[]): boolean {
  const count = (role: Offer["role"]) => dishes.filter((d) => d.role === role).length;
  if (dishes[0]?.role === "set") return dishes.length === 1;
  return dishes[0]?.role === "main" && count("main") === 1 && count("set") === 0 && count("side") <= 1 && count("staple") <= 1;
}

// Scoring ------------------------------------------------------------------

export type RatedMeal = Meal & { price: number; score: number; reason: ReasonCode | null };

/** Maps a value to its position among the candidates, from 0 to 1. 1 is the best */
function closenessIn(values: number[]): (value: number) => number {
  const finite = values.filter(Number.isFinite);
  const min = Math.min(...finite);
  const range = Math.max(...finite) - min;
  return (value) =>
    !Number.isFinite(value) || finite.length === 0 ? 0 : range === 0 ? 1 : Math.min(1, Math.max(0, 1 - (value - min) / range));
}

/** Makes a function that scores a meal out of 100, relative to the candidates of the same week (pool). Taps add to that */
function createRater(pool: Meal[], conditions: SearchConditions, rules: PlanningRules, likedKinds: Offer["kind"][]) {
  const { kind, goal, priorities } = conditions;
  const { weights } = rules;
  // Smaller is better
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
  // Only what the user chose can be a reason
  const reasons = (["nutrition", ...(kind === "any" ? [] : ["kind" as const]), ...priorities] satisfies ReasonCode[])
    .map((code) => ({ code, usual: usual(code) }));
  // There is no order history yet, so every item gets the middle score for past orders and novelty
  const unknown = (weights.history + weights.novelty) / 2;

  // Less or more fat counts as much as a wanted kind of food. The kind of a liked dish counts a third of that
  const fat = conditions.taste?.fat;
  const fatOf = (meal: Meal) => mealNutrition(meal).fat * (fat === "rich" ? -1 : 1);
  const fatCloseness = closenessIn(pool.map(fatOf));
  const tastePoints = (meal: Meal) =>
    (fat ? weights.kind * fatCloseness(fatOf(meal)) : 0) + (likedKinds.includes(meal.dishes[0]!.kind) ? weights.kind / 3 : 0);

  return (meal: Meal): RatedMeal => {
    const points = pointsOf(meal);
    const best = reasons
      .map((r) => ({ code: r.code, above: points[r.code] - r.usual }))
      .filter((r) => r.above >= rules.minReasonPoints)
      .sort((a, b) => b.above - a.above)[0];
    const score = Math.round((sum(Object.values(points)) + unknown + tastePoints(meal)) * 10) / 10;
    return { ...meal, price: mealPrice(meal), score, reason: best?.code ?? null };
  };
}

const mealKey = (meal: Meal) => meal.dishes.map((d) => `${d.menuId}:${d.id}`).join(" ");

/** Highest score first. Ties go to the cheaper, then the quicker, then the lower item ID */
const byScore = (a: RatedMeal, b: RatedMeal) =>
  b.score - a.score || a.price - b.price || mealMinutes(a) - mealMinutes(b) || byText(mealKey(a), mealKey(b));

/** The possible meals within the budget for each slot, highest score first */
export function findCandidates(
  conditions: SearchConditions, stock: Offer[], slots: MealSlot[], rules: PlanningRules,
): { bySlot: RatedMeal[][]; rate: (meal: Meal) => RatedMeal } {
  const likes = conditions.taste?.likes ?? [];
  const likedKinds = stock.filter((offer) => likes.includes(offer.menuId)).map((offer) => offer.kind);
  const shortlist = (slot: MealSlot, dishes: Offer[]) => {
    const alone = dishes.map((dish) => ({ ...slot, dishes: [dish] }));
    if (alone.length === 0) return [];
    return alone.map(createRater(alone, conditions, rules, likedKinds)).sort(byScore)
      .slice(0, rules.shortlist).map((meal) => meal.dishes[0]!);
  };
  const meals = slots.map((slot): Meal[] => {
    const edible = stock.filter((offer) => offer.price <= conditions.budget && canEat(offer, slot));
    const pick = (test: (offer: Offer) => boolean) => shortlist(slot, edible.filter(test));
    const complete = [
      ...pick((o) => o.role === "set" && o.level === 4), ...pick((o) => o.role === "set" && o.level < 4),
    ].map((dish) => [dish]);
    const sides = pick((o) => o.role === "side");
    const staples = pick((o) => o.role === "staple");
    // Add a staple on days when one is available
    const combined = pick((o) => o.role === "main").flatMap((main) =>
      sides.flatMap((side) =>
        staples.length > 0 ? staples.map((staple) => [main, side, staple]) : [[main, side]],
      ),
    );
    return [...complete, ...combined].map((dishes) => ({ ...slot, dishes }))
      .filter((meal) => mealPrice(meal) <= conditions.budget);
  });
  const rate = createRater(meals.flat(), conditions, rules, likedKinds);
  return { bySlot: meals.map((list) => list.map(rate).sort(byScore)), rate };
}

// Rules for a week ---------------------------------------------------------

/** Why a meal does not fit in the week */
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

/** Adds a meal. Returns the reason if it breaks a limit: one of each main a week, shops, frozen meals, stock, or the price of one meal */
function addMeal<M extends Meal>(week: Week<M>, meal: M, limits: Limits): Week<M> | Violation {
  const main = meal.dishes[0]!.menuId;
  if (week.mains.includes(main)) return "repeat";
  if (mealPrice(meal) > limits.budget) return "budget";
  let { price, shipping, providers, deliveries, used } = week;
  for (const dish of meal.dishes) {
    price += dish.price;
    if (!providers.includes(dish.providerId)) providers = [...providers, dish.providerId];
    // Dishes from one shop on the same day share one delivery fee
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
  return { meals: [...week.meals, meal], price, shipping, frozen, mains: [...week.mains, main], providers, deliveries, used };
}

/** Checks a whole week */
export function checkWeek<M extends Meal>(meals: M[], limits: Limits): Week<M> | Violation {
  let week = emptyWeek<M>();
  for (const meal of meals) {
    const next = addMeal(week, meal, limits);
    if (typeof next === "string") return next;
    week = next;
  }
  return week;
}

/**
 * Checks the week with one meal replaced. Only the new meal counts against the budget,
 * because a meal moved to another day may cost more there.
 */
export function checkChange(meals: Meal[], index: number, meal: Meal, limits: Limits): Week<Meal> | Violation {
  const week = checkWeek<Meal>(meals.with(index, meal), { ...limits, budget: Infinity });
  return typeof week !== "string" && mealPrice(meal) > limits.budget ? "budget" : week;
}

/** Total delivery fees, counted even for a week that breaks the rules */
export function shippingOf(meals: Meal[]): number {
  const fees = new Map(
    meals.flatMap((m) => m.dishes).filter((d) => d.method === "delivery")
      .map((d) => [`${d.providerId} ${d.pickupDate}`, d.shippingFee]),
  );
  return sum([...fees.values()]);
}

// Build a week -------------------------------------------------------------

/** How many partial weeks to keep. More finds better plans but takes longer */
const KEEP_BEST = 24;
/** Try every combination of shops only up to this many shops */
const MAX_PROVIDERS_TRIED = 8;

function combinations<T>(items: T[], size: number): T[][] {
  if (size === 0) return [[]];
  return items.flatMap((item, i) => combinations(items.slice(i + 1), size - 1).map((rest) => [item, ...rest]));
}

type Draft = Week<RatedMeal> & { score: number };

const minutesOf = (week: Week<RatedMeal>) => sum(week.meals.map(mealMinutes));
/** Compares by number of meals, total score, price, work, then fewer shops */
const byWeek = (a: Draft, b: Draft) =>
  b.meals.length - a.meals.length ||
  b.score - a.score ||
  weekTotal(a) - weekTotal(b) ||
  minutesOf(a) - minutesOf(b) ||
  a.providers.length - b.providers.length ||
  byText(a.meals.map(mealKey).join("/"), b.meals.map(mealKey).join("/"));

/** Adds one meal at a time from the earliest day, keeping only the best partial weeks */
function searchWeek(bySlot: RatedMeal[][], limits: Limits): Draft {
  let drafts: Draft[] = [{ ...emptyWeek<RatedMeal>(), score: 0 }];
  for (const meals of bySlot) {
    const next = drafts.flatMap((draft) => {
      const grown = meals.flatMap((meal): Draft[] => {
        const week = addMeal(draft, meal, limits);
        if (typeof week === "string") return [];
        const score = Math.round((draft.score + meal.score) * 10) / 10;
        return [{ ...week, score }];
      });
      return [...grown, draft];
    });
    drafts = next.sort(byWeek).slice(0, KEEP_BEST);
  }
  return drafts.sort(byWeek)[0]!;
}

/** Keeps only the best-scoring and the cheapest combination for each main */
function perMain(meals: RatedMeal[]): RatedMeal[] {
  return [...Map.groupBy(meals, (m) => m.dishes[0]!.menuId).values()].flatMap((same) => {
    const cheapest = same.reduce((a, b) => (b.price < a.price ? b : a));
    return cheapest === same[0] ? [cheapest] : [same[0]!, cheapest];
  });
}

/**
 * How the items of a week are picked. Gets only offers that may be used, and returns the meals with the reason for each.
 * buildPlan checks the result again, so a strategy cannot break the rules, only pick worse or fewer meals.
 */
export type PickItems = (input: {
  conditions: SearchConditions; taste: Taste; offers: Offer[]; slots: MealSlot[]; rules: PlanningRules;
}) => RatedMeal[];

/** Fills as many slots as possible, then picks the highest total score. Puts in the liked dishes that fit at the end */
const pickByScore: PickItems = ({ conditions, taste, offers, slots, rules }) => {
  const candidates = findCandidates(conditions, offers, slots, rules);
  const { bySlot } = candidates;

  // The number of shops is limited, so fix the shops first, build a week for each set, and pick the best
  const offered = Map.groupBy(
    bySlot.flat().flatMap((meal) => meal.dishes.map((d) => ({ id: d.providerId, score: meal.score }))),
    (d) => d.id,
  );
  const providers = [...offered]
    .map(([id, dishes]) => ({ id, best: Math.max(...dishes.map((d) => d.score)) }))
    .sort((a, b) => b.best - a.best || byText(a.id, b.id))
    .slice(0, MAX_PROVIDERS_TRIED).map((p) => p.id);
  const limits = { ...rules, budget: conditions.budget };
  const best = combinations(providers, Math.min(rules.maxProviders, providers.length))
    .map((group) => searchWeek(
      bySlot.map((meals) => perMain(meals.filter((m) => m.dishes.every((d) => group.includes(d.providerId))))),
      limits,
    ))
    .sort(byWeek)[0]!;

  let { meals } = best;
  const kept: string[] = [];
  for (const menuId of taste.likes) {
    if (!meals.some((meal) => meal.dishes.some((d) => d.menuId === menuId))) {
      const placed = placeItem(meals, slots, offers.filter((o) => o.menuId === menuId), kept, candidates, limits);
      if (typeof placed === "string") continue;
      ({ meals } = placed);
    }
    kept.push(menuId);
  }
  return meals;
};

/** The strategy in use. Change it here */
const PICK_ITEMS: PickItems = pickByScore;

const NO_TASTE: Taste = { likes: [], avoids: [], levels: [], fat: null };

/** The offers a plan may use: within the price of a meal, not avoided, and of a chosen type. Sides may be of any type */
export function usableOffers({ budget, taste = NO_TASTE }: SearchConditions, offers: Offer[]): Offer[] {
  return offers.filter((offer) => offer.price <= budget && !taste.avoids.includes(offer.menuId)
    && (taste.levels.length === 0 || offer.role === "side" || offer.role === "staple" || taste.levels.includes(offer.level)));
}

export type BuiltPlan = { meals: RatedMeal[]; shipping: number; missing: number };

/**
 * Builds a week from offers that already match the area and the allergens.
 * The rules are applied here, before and after the strategy picks, so they hold for every strategy.
 */
export function buildPlan(
  conditions: SearchConditions, offers: Offer[], weekStart: string, rules: PlanningRules, pick = PICK_ITEMS,
): BuiltPlan {
  const slots = wantedSlots(conditions, weekStart);
  const usable = usableOffers(conditions, weekStock(offers, weekStart));
  const picked = pick({ conditions, taste: conditions.taste ?? NO_TASTE, offers: usable, slots, rules });
  const allowed = new Set(usable);
  let week = emptyWeek<RatedMeal>();
  for (const slot of slots) {
    const meal = picked.find((m) => sameSlot(m, slot));
    if (!meal || !isMeal(meal.dishes) || !meal.dishes.every((d) => allowed.has(d) && canEat(d, slot))) continue;
    const next = addMeal(week, { ...meal, price: mealPrice(meal) }, { ...rules, budget: conditions.budget });
    if (typeof next !== "string") week = next;
  }
  return { meals: week.meals, shipping: week.shipping, missing: slots.length - week.meals.length };
}

// Adjust -------------------------------------------------------------------

/**
 * Cheaper, better or less work. Replaces the one meal that improves the chosen factor the most.
 * candidates is in the same order as meals. Pass an empty list for meals that must stay.
 * Returns null if no meal can be replaced within the other conditions.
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
      const week = checkChange(meals, index, meal, limits);
      if (typeof week === "string") continue;
      const gain = quickGain ?? before - weekTotal(week);
      // On a tie, keep the earlier day and the higher-scoring candidate
      if (gain > (best?.gain ?? 0) + 1e-9) best = { index, meal, gain };
    }
  });
  return best;
}

/**
 * Puts an item into the week, in the empty or existing meal where the total score ends up highest.
 * offers are the item's offers. Dishes on the menus in keep must stay in the week. Returns why if it fits nowhere.
 */
export function placeItem(
  meals: RatedMeal[], slots: MealSlot[], offers: Offer[], keep: string[],
  { bySlot, rate }: ReturnType<typeof findCandidates>, limits: Limits,
): { meals: RatedMeal[]; slot: MealSlot } | "week" | "main" | Violation {
  let best: { meals: RatedMeal[]; slot: MealSlot; gain: number } | null = null;
  let problem: "week" | "main" | Violation = "week";
  slots.forEach((slot, i) => {
    const old = meals.find((meal) => sameSlot(meal, slot));
    for (const offer of offers) {
      if (!canEat(offer, slot)) continue;
      const dishes = withDish(old?.dishes ?? [], offer, bySlot[i]!);
      const fits = isMeal(dishes) && dishes.includes(offer);
      const { date, mealTime } = slot;
      const meal = fits ? rate({ date, mealTime, dishes }) : null;
      const next = slots.flatMap((s) => (s === slot ? meal ?? [] : meals.find((m) => sameSlot(m, s)) ?? []));
      const lost = keep.some((id) => !next.some((m) => m.dishes.some((d) => d.menuId === id)));
      const week = meal && !lost ? checkWeek(next, limits) : null;
      if (!meal || !week || typeof week === "string") {
        // Prefer a weekly limit over "needs a main", and that over "no day"
        if (typeof week === "string") problem = week;
        else if (problem === "week" && !fits) problem = "main";
        continue;
      }
      const gain = meal.score - (old?.score ?? 0);
      if (!best || gain > best.gain) best = { meals: next, slot: { date, mealTime }, gain };
    }
  });
  return best ?? problem;
}

/** How many meals are new or different, and the change in price and work */
export function diffPlans(
  before: { meals: Meal[]; total: number }, after: { meals: Meal[]; shipping: number },
): PlanDiff {
  const key = (meal: Meal) => `${meal.date} ${meal.mealTime} ${meal.dishes.map((d) => d.id).join()}`;
  const old = new Set(before.meals.map(key));
  const minutes = (meals: Meal[]) => sum(meals.map(mealMinutes));
  return {
    count: after.meals.filter((meal) => !old.has(key(meal))).length,
    priceDiff: sum(after.meals.map(mealPrice)) + after.shipping - before.total,
    minutesDiff: minutes(after.meals) - minutes(before.meals),
  };
}

// Find items ---------------------------------------------------------------

/**
 * Items that match, one per dish on the menu, closest to the nutrition goal first.
 * Chosen priorities add to the score. Sides and staples come after full meals and mains.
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
