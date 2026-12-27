import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/dates";
import { buildPlan, findItems } from "@/lib/planner";
import type { Offer, SearchConditions } from "@/lib/types";

const MONDAY = "2027-01-04";

function offer(menu: number, provider: number, day = 0, over: Partial<Offer> = {}): Offer {
  const pickupDate = addDays(MONDAY, day);
  const mealTime = over.mealTime ?? "lunch";
  const pickupStart = new Date(`${pickupDate}T${mealTime === "lunch" ? "11" : "17"}:00:00+09:00`);
  return {
    id: `${menu}-${day}-${mealTime}`, menuId: `menu-${menu}`, name: `料理${menu}`, kind: "meat",
    price: 800, image: null, kcal: 500, protein: 20, fat: 14, carbs: 70, salt: 2, allergens: [],
    providerId: `provider-${provider}`, providerName: `店${provider}`, pickupDate, mealTime,
    pickupStart, pickupEnd: pickupStart, consumeBy: pickupStart, orderDeadline: pickupStart,
    ...over,
  };
}

function conditions(over: Partial<SearchConditions> = {}): SearchConditions {
  return { mode: "plan", lunchDays: [0], dinnerDays: [], budget: 5000, kind: "any", goal: "balance", ...over };
}

const total = (lines: { price: number }[]) => lines.reduce((sum, l) => sum + l.price, 0);
const menus = (lines: { offer: Offer }[]) => lines.map((l) => l.offer.menuId);

describe("buildPlan", () => {
  it("頼まれた日と昼夜を、早い順に埋める", () => {
    const offers = [0, 1, 2].flatMap((day) =>
      [1, 2, 3, 4].flatMap((n) => [offer(n, n, day), offer(n, n, day, { mealTime: "dinner" })]),
    );
    const { lines, missing } = buildPlan(conditions({ lunchDays: [2, 0], dinnerDays: [0] }), offers);
    expect(missing).toBe(0);
    expect(lines.map((l) => [l.offer.pickupDate, l.offer.mealTime])).toEqual([
      ["2027-01-04", "lunch"], ["2027-01-04", "dinner"], ["2027-01-06", "lunch"],
    ]);
  });

  it("同じ料理は週1回、同じお店は週2回までにし、足りない食数を返す", () => {
    const days = [0, 1, 2, 3, 4] as const;
    const oneMenu = buildPlan(conditions({ lunchDays: [...days] }), days.map((d) => offer(1, 1, d)));
    expect(oneMenu.lines).toHaveLength(1);
    expect(oneMenu.missing).toBe(4);

    const oneShop = days.flatMap((d) => [1, 2, 3, 4].map((n) => offer(n, 1, d)));
    const plan = buildPlan(conditions({ lunchDays: [...days] }), oneShop);
    expect(new Set(menus(plan.lines)).size).toBe(2);
    expect(plan.missing).toBe(3);
  });

  it("点の高い食事で予算を使い切らず、残りの日の分を残す", () => {
    const offers = [
      offer(1, 1, 0, { price: 1000, protein: 40 }),
      offer(2, 2, 0, { price: 700, protein: 10 }),
      offer(3, 3, 1, { price: 700, protein: 10 }),
    ];
    const wanted = conditions({ lunchDays: [0, 1], budget: 1500, goal: "protein" });
    const plan = buildPlan(wanted, offers);
    expect(menus(plan.lines)).toEqual(["menu-2", "menu-3"]);
    expect(total(plan.lines)).toBeLessThanOrEqual(1500);
  });

  it("あとの日にその料理しかなければ、先の日で使わない", () => {
    const offers = [offer(1, 1, 0, { protein: 40 }), offer(2, 2, 0), offer(1, 1, 1, { protein: 40 })];
    const plan = buildPlan(conditions({ lunchDays: [0, 1], goal: "protein" }), offers);
    expect(menus(plan.lines)).toEqual(["menu-2", "menu-1"]);
  });

  it("予算が足りなければ、予算を超えずに入るだけ入れる", () => {
    const offers = [0, 1, 2].flatMap((d) => [1, 2, 3].map((n) => offer(n, n, d, { price: 700 })));
    const plan = buildPlan(conditions({ lunchDays: [0, 1, 2], budget: 1500 }), offers);
    expect(total(plan.lines)).toBe(1400);
    expect(plan.missing).toBe(1);
  });

  it("1食の目安の1.5倍ちょうどは残し、超えたら外す", () => {
    const wanted = conditions({ lunchDays: [0, 1], budget: 1600 });
    expect(buildPlan(wanted, [offer(1, 1, 0, { price: 1200 })]).lines).toHaveLength(1);
    expect(buildPlan(wanted, [offer(1, 1, 0, { price: 1201 })]).lines).toHaveLength(0);
  });

  it("好みに合う食事を選び、本当に当てはまる理由だけを付ける", () => {
    const offers = [
      offer(1, 1, 0, { salt: 1 }), offer(2, 2, 0, { kind: "fish", salt: 2 }),
      offer(1, 1, 1, { salt: 1 }), offer(3, 3, 1, { salt: 3 }),
    ];
    const plan = buildPlan(conditions({ lunchDays: [0, 1], kind: "fish", goal: "salt" }), offers);
    expect(plan.lines.map((l) => [l.offer.menuId, l.reason])).toEqual([
      ["menu-2", "魚の希望に合う"], ["menu-1", "塩分が少なめ"],
    ]);
    expect(buildPlan(conditions(), [offer(1, 1), offer(2, 2)]).lines[0]?.reason).toBeNull();
  });

  it("バランスは、エネルギー比率の目安に近いほうを選ぶ", () => {
    const offers = [offer(1, 1, 0, { protein: 50, fat: 5, carbs: 60 }), offer(2, 2, 0, { price: 900 })];
    expect(menus(buildPlan(conditions(), offers).lines)).toEqual(["menu-2"]);
  });

  it("同点なら安いほう、次に番号の小さいほうを選び、候補の順番に左右されない", () => {
    const offers = [0, 1, 2].flatMap((d) =>
      [1, 2, 3, 4, 5].map((n) => offer(n, n % 3, d, { price: n === 4 ? 700 : 800 })),
    );
    const wanted = conditions({ lunchDays: [0, 1, 2] });
    const plan = buildPlan(wanted, offers);
    expect(menus(plan.lines)).toEqual(["menu-4", "menu-1", "menu-2"]);
    expect(buildPlan(wanted, offers.toReversed())).toEqual(plan);
  });

  it("候補も日もなければ空で返す", () => {
    expect(buildPlan(conditions(), [])).toEqual({ lines: [], missing: 1 });
    expect(buildPlan(conditions({ lunchDays: [] }), [offer(1, 1)])).toEqual({ lines: [], missing: 0 });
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
      conditions({ mode: "items", lunchDays: [0, 1], budget: 900, kind: "fish", goal: "protein" }), offers,
    );
    expect(found.map((o) => o.id)).toEqual(["2-0-lunch", "5-0-lunch", "1-0-lunch"]);
  });
});
