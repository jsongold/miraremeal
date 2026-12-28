import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/dates";
import { buildPlan, canEat, checkWeek, findItems, isMeal, mealMinutes, tuneWeek, weekStock } from "@/lib/planner";
import type { Meal, Offer, PlanningRules, SearchConditions } from "@/lib/types";

const MONDAY = "2027-01-04";
const RULES: PlanningRules = {
  weights: { kind: 30, nutrition: 20, history: 10, novelty: 10, tradeoff: 30 },
  normalWeight: 2, priorityWeight: 3, shortlist: 10, maxPriceRatio: 1.5, maxProviders: 3, maxFrozen: 5,
  minReasonPoints: 3,
};

/** できたての1食 */
function offer(menu: number, provider: number, day = 0, over: Partial<Offer> = {}): Offer {
  const pickupDate = addDays(MONDAY, day);
  const mealTime = over.mealTime ?? "lunch";
  const pickupStart = new Date(`${pickupDate}T${mealTime === "lunch" ? "11" : "17"}:00:00+09:00`);
  return {
    id: `${menu}-${day}-${mealTime}`, menuId: `menu-${menu}`, name: `料理${menu}`, kind: "meat",
    level: 4, role: "set", method: "pickup", homeMinutes: 0, needsCooking: false, cookingSteps: [],
    storageId: "chilled", cuisine: null, remaining: 20, shippingFee: 0,
    price: 800, image: null, kcal: 500, protein: 20, fat: 14, carbs: 70, salt: 2, allergens: [],
    providerId: `provider-${provider}`, providerName: `店${provider}`, pickupDate, mealTime,
    pickupStart, pickupEnd: pickupStart, consumeBy: new Date(pickupStart.getTime() + 5 * 60 * 60 * 1000),
    orderDeadline: pickupStart,
    ...over,
  };
}

/** 前の日曜の18:00に届き、days 日もつ品 */
function stocked(menu: number, provider: number, days: number, over: Partial<Offer> = {}): Offer {
  const pickupStart = new Date(`${addDays(MONDAY, -1)}T18:00:00+09:00`);
  return offer(menu, provider, -1, {
    level: 2, role: "main", method: "delivery", mealTime: "dinner", homeMinutes: 5, shippingFee: 300, price: 400,
    pickupStart, consumeBy: new Date(pickupStart.getTime() + days * 24 * 60 * 60 * 1000), ...over,
  });
}
const side = (menu: number, provider: number, over: Partial<Offer> = {}) =>
  stocked(menu, provider, 6, { role: "side", price: 200, homeMinutes: 3, ...over });
const staple = (menu: number, provider: number, over: Partial<Offer> = {}) =>
  stocked(menu, provider, 60, { role: "staple", price: 100, homeMinutes: 2, storageId: "ambient", ...over });

function conditions(over: Partial<SearchConditions> = {}): SearchConditions {
  return {
    mode: "plan", lunchDays: [0], dinnerDays: [], budget: 5000, kind: "any", goal: "balance",
    maxEffort: "cook", priorities: [], method: "any", freshMethod: "pickup", ...over,
  };
}

const build = (over: Partial<SearchConditions>, offers: Offer[], rules = RULES) =>
  buildPlan(conditions(over), offers, MONDAY, rules);
const menus = (meals: Meal[]) => meals.map((m) => m.dishes.map((d) => d.menuId.slice(5)).join("+"));

describe("食べられる日", () => {
  it("できたては当日だけ、ほかは届いた次の日から期限まで", () => {
    const at = (day: number, mealTime: "lunch" | "dinner" = "lunch") => ({ date: addDays(MONDAY, day), mealTime });
    expect([0, 1].map((d) => canEat(offer(1, 1, 0), at(d)))).toEqual([true, false]);
    expect(canEat(offer(1, 1, 0), at(0, "dinner"))).toBe(false);
    // 日曜18:00に届いて5日もつ品は、金曜の昼まで
    const chicken = stocked(1, 1, 5);
    expect(canEat(chicken, at(-1, "dinner"))).toBe(false);
    expect([canEat(chicken, at(0)), canEat(chicken, at(4)), canEat(chicken, at(4, "dinner"))]).toEqual([true, true, false]);
  });

  it("同じお店の1週間分は、週の前の最後の1回で受け取る", () => {
    const early = stocked(1, 1, 30, { id: "early", pickupDate: addDays(MONDAY, -3) });
    const late = stocked(1, 1, 30, { id: "late" });
    const other = stocked(2, 2, 30, { id: "other", pickupDate: addDays(MONDAY, -3) });
    expect(weekStock([early, late, other], MONDAY).map((o) => o.id)).toEqual(["late", "other"]);
  });
});

describe("buildPlan", () => {
  it("頼まれた日と昼夜を、早い順に埋める", () => {
    const offers = [0, 1, 2].flatMap((day) =>
      [1, 2, 3, 4].flatMap((n) => [offer(n, n, day), offer(n, n, day, { mealTime: "dinner" })]),
    );
    const { meals, missing } = build({ lunchDays: [2, 0], dinnerDays: [0] }, offers);
    expect(missing).toBe(0);
    expect(meals.map((m) => [m.date, m.mealTime])).toEqual([
      ["2027-01-04", "lunch"], ["2027-01-04", "dinner"], ["2027-01-06", "lunch"],
    ]);
  });

  it("主菜に副菜と主食を付けて1食にし、副菜と主食は同じ週に何度でも使う", () => {
    const { meals, shipping } = build(
      { lunchDays: [0, 1] }, [stocked(1, 1, 6), stocked(2, 1, 6), side(3, 1), staple(4, 1)],
    );
    expect(menus(meals).sort()).toEqual(["1+3+4", "2+3+4"]);
    expect(meals.map((m) => [m.price, mealMinutes(m)])).toEqual([[700, 10], [700, 10]]);
    // 同じお店の同じ配送なので、送料は1回
    expect(shipping).toBe(300);
  });

  it("主菜だけ、副菜だけでは1食にしない", () => {
    expect(build({}, [stocked(1, 1, 6)]).meals).toEqual([]);
    expect(build({}, [side(1, 1), staple(2, 1)]).meals).toEqual([]);
  });

  it("送料を入れて予算を超えるなら入れない", () => {
    const offers = [stocked(1, 1, 6), side(2, 1)];
    expect(build({ budget: 900 }, offers).meals).toHaveLength(1);
    expect(build({ budget: 899 }, offers).meals).toHaveLength(0);
  });

  it("同じ料理は週1回、お店は週3つまで。どのお店にするかは、多く埋まるように選ぶ", () => {
    const days = [0, 1, 2, 3, 4] as const;
    expect(build({ lunchDays: [...days] }, days.map((d) => offer(1, 1, d)))).toMatchObject({ missing: 4 });
    // 点の高いお店4つは1品ずつ、点の低いお店5は3品
    const offers = days.flatMap((d) => [
      ...[1, 2, 3, 4].map((n) => offer(n, n, d, { price: 700 })), ...[5, 6, 7].map((n) => offer(n, 5, d)),
    ]);
    const plan = build({ lunchDays: [...days] }, offers);
    expect(plan.missing).toBe(0);
    expect(new Set(plan.meals.flatMap((m) => m.dishes.map((o) => o.providerId))).size).toBe(3);
  });

  it("冷凍の食事と在庫の上限を守る", () => {
    const frozen = [1, 2, 3].map((n) => stocked(n, 1, 30, { level: 3, role: "set", storageId: "frozen" }));
    expect(build({ lunchDays: [0, 1, 2] }, frozen, { ...RULES, maxFrozen: 2 }).meals).toHaveLength(2);
    const offers = [stocked(1, 1, 6), stocked(2, 1, 6), side(3, 1, { remaining: 1 })];
    expect(build({ lunchDays: [0, 1] }, offers).meals).toHaveLength(1);
  });

  it("期限の短い品を先に食べ、冷凍はあとに回す", () => {
    const offers = [
      stocked(1, 1, 30, { level: 3, role: "set", storageId: "frozen", price: 700, homeMinutes: 5 }),
      stocked(2, 1, 6, { level: 3, role: "set", price: 700 }),
    ];
    expect(menus(build({ lunchDays: [0, 3] }, offers).meals)).toEqual(["2", "1"]);
  });

  it("点の高い食事で予算を使い切らず、残りの日の分を残す", () => {
    const offers = [
      offer(1, 1, 0, { price: 1000, protein: 40 }), offer(2, 2, 0, { price: 700, protein: 10 }),
      offer(3, 3, 1, { price: 700, protein: 10 }),
    ];
    expect(menus(build({ lunchDays: [0, 1], budget: 1500, goal: "protein" }, offers).meals)).toEqual(["2", "3"]);
  });

  it("あとの日にその料理しかなければ、先の日で使わない", () => {
    const offers = [offer(1, 1, 0, { protein: 40 }), offer(2, 2, 0), offer(1, 1, 1, { protein: 40 })];
    expect(menus(build({ lunchDays: [0, 1], goal: "protein" }, offers).meals)).toEqual(["2", "1"]);
  });

  it("1食の目安の1.5倍ちょうどは残し、超えたら外す", () => {
    const wanted = { lunchDays: [0, 1], budget: 1600 } satisfies Partial<SearchConditions>;
    expect(build(wanted, [offer(1, 1, 0, { price: 1200 })]).meals).toHaveLength(1);
    expect(build(wanted, [offer(1, 1, 0, { price: 1201 })]).meals).toHaveLength(0);
  });

  it("重視するものを変えると、選ぶ食事が変わる", () => {
    const offers = [
      offer(1, 1, 0, { price: 900 }),
      stocked(2, 2, 6, { level: 3, role: "set", price: 600, homeMinutes: 20 }),
    ];
    // 鮮度と手間はできたて、価格は届く品が上
    expect(menus(build({ priorities: ["quality", "ease"] }, offers).meals)).toEqual(["1"]);
    const cheap = { ...RULES, priorityWeight: 9 };
    const plan = build({ priorities: ["price"] }, offers, cheap);
    expect(menus(plan.meals)).toEqual(["2"]);
    expect(plan.meals[0]!.reason).toBe("price");
  });

  it("好みに合う食事を選び、本当に当てはまる理由だけを付ける", () => {
    const offers = [
      offer(1, 1, 0, { salt: 1 }), offer(2, 2, 0, { kind: "fish", salt: 2 }),
      offer(1, 1, 1, { salt: 1 }), offer(3, 3, 1, { salt: 3 }),
    ];
    const plan = build({ lunchDays: [0, 1], kind: "fish", goal: "salt" }, offers);
    expect(plan.meals.map((m) => [menus([m])[0], m.reason])).toEqual([["2", "kind"], ["1", "nutrition"]]);
    expect(build({}, [offer(1, 1), offer(2, 2)]).meals[0]?.reason).toBeNull();
  });

  it("同点なら安いほう、次に番号の小さいほうを選び、候補の順番に左右されない", () => {
    const offers = [0, 1, 2].flatMap((d) =>
      [1, 2, 3, 4, 5].map((n) => offer(n, n % 3, d, { price: n === 4 ? 700 : 800 })),
    );
    const plan = build({ lunchDays: [0, 1, 2] }, offers);
    expect(menus(plan.meals).sort()).toEqual(["1", "2", "4"]);
    expect(build({ lunchDays: [0, 1, 2] }, offers.toReversed())).toEqual(plan);
  });

  it("候補も日もなければ空で返す", () => {
    expect(build({}, [])).toEqual({ meals: [], shipping: 0, missing: 1 });
    expect(build({ lunchDays: [] }, [offer(1, 1)])).toEqual({ meals: [], shipping: 0, missing: 0 });
  });
});

describe("tuneWeek", () => {
  const slot = { date: MONDAY, mealTime: "lunch" } as const;
  const meal = (...dishes: Offer[]): Meal => ({ ...slot, dishes });
  const rules = { maxProviders: 3, maxFrozen: 5 };

  it("いちばん効く1食を選び、送料が増えて高くなる替え方はしない", () => {
    const now = [meal(offer(1, 1, 0, { price: 800 }))];
    const delivered = meal(stocked(2, 2, 6, { level: 3, role: "set", price: 600, shippingFee: 300 }));
    const nearby = meal(offer(3, 1, 0, { price: 750 }));
    expect(tuneWeek(now, [[delivered, nearby]], "price", conditions(), rules)?.meal).toBe(nearby);
    expect(tuneWeek(now, [[delivered]], "price", conditions(), rules)).toBeNull();
  });

  it("予算や同じ料理の決まりに合わなければ、替えない", () => {
    const now = [meal(stocked(1, 1, 6, { level: 3, role: "set" })), { ...meal(offer(2, 1, 1)), date: addDays(MONDAY, 1) }];
    const easy = meal(offer(2, 1, 0));
    expect(tuneWeek(now, [[easy], []], "ease", conditions(), rules)).toBeNull();
    const pricey = meal(offer(3, 1, 0, { price: 3000 }));
    expect(tuneWeek(now, [[pricey], []], "ease", conditions({ budget: 3000 }), rules)).toBeNull();
    expect(tuneWeek(now, [[pricey], []], "ease", conditions({ budget: 3800 }), rules)).toMatchObject({ index: 0 });
  });
});

describe("1食と1週間の決まり", () => {
  it("1食に入れられる品の組み合わせ", () => {
    const [main, a, b, rice] = [stocked(1, 1, 6), side(2, 1), side(3, 1), staple(4, 1)];
    expect([[main], [main, a], [main, rice], [main, a, rice], [offer(5, 1)]].every(isMeal)).toBe(true);
    expect([[], [a], [a, main], [main, a, b], [main, main], [offer(5, 1), a]].some(isMeal)).toBe(false);
  });

  it("守れない決まりを返す", () => {
    const week = [0, 1, 2, 3].map((n) => ({ date: addDays(MONDAY, n), mealTime: "lunch" as const, dishes: [offer(n, n, n)] }));
    expect(checkWeek(week, { ...RULES, budget: 9000 })).toBe("providers");
    expect(checkWeek(week.slice(1), { ...RULES, budget: 2000 })).toBe("budget");
    expect(checkWeek(week.slice(1), { ...RULES, budget: 2400 })).toMatchObject({ price: 2400, shipping: 0 });
  });
});

describe("findItems", () => {
  it("価格、種類、日で絞り、料理ごとに最も早い1件を目標に近い順に並べる", () => {
    const fish = { kind: "fish" } as const;
    const offers = [
      offer(1, 1, 1, { ...fish, protein: 20 }), offer(1, 1, 0, { ...fish, protein: 20 }),
      offer(2, 1, 0, { ...fish, protein: 30 }), offer(5, 1, 0, { ...fish, protein: 20, price: 700 }),
      offer(3, 1, 0, { ...fish, price: 901 }), offer(4, 1, 0), offer(6, 1, 2, fish),
    ];
    const found = findItems(
      conditions({ mode: "items", lunchDays: [0, 1], budget: 900, kind: "fish", goal: "protein" }), offers, MONDAY, RULES,
    );
    expect(found.map((o) => o.id)).toEqual(["2-0-lunch", "5-0-lunch", "1-0-lunch"]);
  });

  const find = (over: Partial<SearchConditions>, offers: Offer[]) =>
    findItems(conditions({ mode: "items", budget: 1200, ...over }), offers, MONDAY, RULES).map((o) => o.menuId.slice(5));

  it("届く品は、選んだ日のどれかに期限内で食べられるものだけ出す", () => {
    const chilled = stocked(1, 1, 3);
    expect(find({ lunchDays: [0] }, [chilled])).toEqual(["1"]);
    expect(find({ lunchDays: [4] }, [chilled])).toEqual([]);
    expect(find({ lunchDays: [4, 1] }, [chilled])).toEqual(["1"]);
  });

  it("和食と洋食でも絞れる。分けていない商品は、どちらにも出さない", () => {
    const offers = [offer(1, 1, 0, { cuisine: "japanese" }), offer(2, 1, 0, { cuisine: "western" }), offer(3, 1)];
    expect(find({ kind: "japanese" }, offers)).toEqual(["1"]);
    expect(find({ kind: "any" }, offers)).toHaveLength(3);
  });

  it("重視するものを選ぶと、その順に寄せる。副菜と主食は最後に出す", () => {
    const offers = [
      side(1, 1, { price: 200, protein: 99 }),
      offer(2, 1, 0, { price: 900, protein: 30 }),
      stocked(3, 1, 6, { level: 3, role: "set", price: 600, protein: 25, homeMinutes: 10 }),
      offer(4, 1, 0, { price: 700, protein: 10 }),
    ];
    expect(find({ goal: "protein" }, offers)).toEqual(["2", "3", "4", "1"]);
    expect(find({ goal: "protein", priorities: ["price"] }, offers)).toEqual(["3", "4", "2", "1"]);
    expect(find({ goal: "protein", priorities: ["ease"] }, offers)[0]).toBe("2");
  });
});
