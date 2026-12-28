import { existsSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type * as Chat from "@/lib/chat";
import { addDays, jstDate, mondayOf } from "@/lib/dates";
import { en } from "@/lib/i18n/en";
import { entryText } from "@/lib/i18n/entry-text";
import { ja } from "@/lib/i18n/ja";
import { applyWeek } from "@/lib/options";
import type { db as Db } from "@/lib/db";
import type * as Proposals from "@/lib/proposals";
import type { ChatEntry, Offer, PanelConditions, Plan, Preferences, Priority } from "@/lib/types";
import { resetDatabase } from "../scripts/reset";

// Sample meals cover 5 weeks from today, so dates are computed from today
const MONDAY = addDays(mondayOf(jstDate(new Date())), 7);
/** Order deadline for Monday's meals (18:00 three days before) */
const DEADLINE = new Date(`${addDays(MONDAY, -3)}T18:00:00+09:00`);
const NOW = new Date(DEADLINE.getTime() - 60_000);

const PREFS: Preferences = {
  areaId: "sample", lunchDays: [0, 1, 2, 3, 4], dinnerDays: [], mealBudget: 900,
  maxEffort: "heat", priorities: [],
  excludedAllergens: ["shrimp"], nutritionGoal: "protein", freshMethod: "pickup", suggestionsEnabled: true,
};
const CONDITIONS: PanelConditions = {
  mode: "plan", lunchDays: [0, 1, 2, 3, 4], dinnerDays: [], budget: 900, kind: "fish", goal: "salt",
  maxEffort: "none", priorities: [], method: "any",
};

/** Before the deadline of items that arrive on Sunday */
const EARLY = new Date(`${addDays(MONDAY, -5)}T09:00:00+09:00`);

let chat: typeof Chat;
let proposals: typeof Proposals;
let db: typeof Db;
let userId: string;

async function newUser(): Promise<string> {
  const email = `${crypto.randomUUID()}@example.com`;
  const [user] = await db()<{ id: string }[]>`insert into profiles (email) values (${email}) returning id`;
  return user!.id;
}
const plansOf = (entries: ChatEntry[]): Plan[] =>
  entries.flatMap((e) => (e.kind === "proposal" ? [e.plan] : []));

const EFFORT_NAMES = { none: "そのまま食べる", heat: "温めるだけ", cook: "加熱もする" };
const textOf = (entry: ChatEntry) => entryText(entry, ja, EFFORT_NAMES);

beforeAll(async () => {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL is not set");
  await resetDatabase(url);
  process.env.DATABASE_URL = url;
  chat = await import("@/lib/chat");
  proposals = await import("@/lib/proposals");
  ({ db } = await import("@/lib/db"));
});
beforeEach(async () => {
  userId = await newUser();
});
afterAll(async () => {
  await db?.().end();
});

describe("weekly suggestion", () => {
  it("respects the budget and allergens, and describes the choice in text and a card", async () => {
    await chat.ensureWeeklySuggestion(userId, PREFS, NOW);
    const entries = await chat.getChat(userId, "ja");
    expect(entries).toHaveLength(1);
    const [plan] = plansOf(entries);
    expect(plan).toMatchObject({ source: "suggestion", status: "proposed", weekStart: MONDAY, missing: 0 });
    expect(plan!.meals.map((m) => m.date)).toEqual([0, 1, 2, 3, 4].map((d) => addDays(MONDAY, d)));
    expect(plan!.meals.every((m) => m.dishes.every((d) => !d.allergens.includes("shrimp")))).toBe(true);
    expect(plan!.meals.every((m) => m.price <= 900)).toBe(true);
    expect(textOf(entries[0]!)).toContain("昼ごはんを5食選びました。どれも1食900円以内です。えびを除いています。");
    expect(textOf(entries[0]!)).not.toMatch(/[!！]/);
  });

  it("makes one proposal and one message even when called at the same time", async () => {
    await Promise.all(Array.from({ length: 5 }, () => chat.ensureWeeklySuggestion(userId, PREFS, NOW)));
    expect(await chat.getChat(userId, "ja")).toHaveLength(1);
    const rows = await db()`select id from proposals where user_id = ${userId}`;
    expect(rows).toHaveLength(1);
  });

  it("does not suggest a skipped week again", async () => {
    await chat.ensureWeeklySuggestion(userId, PREFS, NOW);
    const [plan] = plansOf(await chat.getChat(userId, "ja"));
    await proposals.dismissPlan(userId, plan!.proposalId);
    await chat.ensureWeeklySuggestion(userId, PREFS, NOW);
    expect(plansOf(await chat.getChat(userId, "ja")).map((p) => p.status)).toEqual(["dismissed"]);
  });

  it("moves to the next complete week once Monday's deadline has passed", async () => {
    await chat.ensureWeeklySuggestion(userId, PREFS, DEADLINE);
    const [plan] = plansOf(await chat.getChat(userId, "ja"));
    expect(plan!.weekStart).toBe(addDays(MONDAY, 7));
    expect(plan!.meals.every((m) => m.dishes.every((d) => d.orderDeadline > DEADLINE))).toBe(true);
  });

  it("prefers a later complete week over an earlier one that only looks full slot by slot", async () => {
    // Every day of the first week has a candidate, but all share one main dish, which is allowed once a week
    await db()`update offers set status = 'stopped'
      where (pickup_start at time zone 'Asia/Tokyo')::date between ${MONDAY}::date and ${addDays(MONDAY, 6)}::date
        and menu_id <> (select id from menus where name = 'そぼろ三色弁当')`;
    try {
      await chat.ensureWeeklySuggestion(userId, { ...PREFS, maxEffort: "none" }, NOW);
      const [plan] = plansOf(await chat.getChat(userId, "ja"));
      expect(plan).toMatchObject({ weekStart: addDays(MONDAY, 7), missing: 0 });
    } finally {
      await db()`update offers set status = 'open'`;
    }
  });

  it("makes nothing for people who declined or have no matching meals", async () => {
    await chat.ensureWeeklySuggestion(userId, { ...PREFS, suggestionsEnabled: false }, NOW);
    await chat.ensureWeeklySuggestion(userId, { ...PREFS, excludedAllergens: ["soy", "milk"] }, NOW);
    await chat.ensureWeeklySuggestion(userId, { ...PREFS, areaId: "elsewhere" }, NOW);
    expect(await chat.getChat(userId, "ja")).toEqual([]);
  });

  it("lets only the owner skip a proposal", async () => {
    await chat.ensureWeeklySuggestion(userId, PREFS, NOW);
    const [plan] = plansOf(await chat.getChat(userId, "ja"));
    await proposals.dismissPlan(await newUser(), plan!.proposalId);
    expect(plansOf(await chat.getChat(userId, "ja"))[0]!.status).toBe("proposed");
  });
});

describe("search panel", () => {
  it("updates the current suggestion in one card and says what changed", async () => {
    await chat.ensureWeeklySuggestion(userId, PREFS, NOW);
    const [before] = plansOf(await chat.getChat(userId, "ja"));
    await chat.searchByPanel(userId, PREFS, CONDITIONS, NOW);
    const after = await chat.getChat(userId, "ja");
    expect(after.map((e) => [e.role, e.kind])).toEqual([
      ["system", "proposal"], ["user", "request"], ["system", "proposal"],
    ]);
    expect(after.map((e) => e.kind === "proposal" && e.latest)).toEqual([false, false, true]);
    expect(textOf(after[1]!)).toBe("月〜金の昼、1食900円まで、手間は「そのまま食べる」まで、魚、塩分少なめで献立をさがす");
    expect(textOf(after[2]!)).toMatch(/^提案を\d食変えました。/);
    const plan = plansOf(after)[1]!;
    expect(plan).toMatchObject({ groupId: before!.groupId, source: "panel", conditions: CONDITIONS });
    // The weekly suggestion is not made again after an update
    await chat.ensureWeeklySuggestion(userId, PREFS, NOW);
    expect(await chat.getChat(userId, "ja")).toHaveLength(3);
  });

  it("keeps a saved suggestion and adds a new one", async () => {
    await chat.ensureWeeklySuggestion(userId, PREFS, NOW);
    const [saved] = plansOf(await chat.getChat(userId, "ja"));
    await proposals.savePlan(userId, saved!.proposalId, true);
    await chat.searchByPanel(userId, PREFS, CONDITIONS, NOW);
    const [kept, added] = plansOf(await chat.getChat(userId, "ja"));
    expect(kept).toMatchObject({ proposalId: saved!.proposalId, status: "proposed", saved: true });
    expect(added!.groupId).not.toBe(saved!.groupId);
  });

  it("lists one matching item per dish on the menu", async () => {
    await chat.searchByPanel(userId, PREFS, { ...CONDITIONS, mode: "items", budget: 890 }, NOW);
    const [request, result] = await chat.getChat(userId, "ja");
    expect(textOf(request!)).toBe("月〜金の昼、1品890円まで、手間は「そのまま食べる」まで、魚、塩分少なめで商品をさがす");
    if (result?.kind !== "items") throw new Error("There is no items card");
    // The mackerel costs 900 yen, and the shrimp is excluded as an allergen
    expect(result.results.offers.map((o) => o.name)).toEqual(["鮭と雑穀ごはん弁当"]);
    expect(result.results.offers[0]!.pickupDate).toBe(MONDAY);
  });

  it("suggests the lowest price per meal that really adds meals", async () => {
    await chat.searchByPanel(userId, PREFS, { ...CONDITIONS, budget: 800 }, NOW);
    const [, result] = await chat.getChat(userId, "ja");
    const [plan] = plansOf([result!]);
    expect(plan!.missing).toBeGreaterThan(0);
    expect(textOf(result!)).toContain(`${plan!.missing}食分が足りません。`);
    const [, budget, more] = textOf(result!).match(/1食の予算を([\d,]+)円にすると、(\d)食増やせます/)!;
    const enough = Number(budget!.replace(",", ""));
    for (const [amount, missing] of [[enough, plan!.missing - Number(more)], [enough - 100, plan!.missing]]) {
      const other = await newUser();
      await chat.searchByPanel(other, PREFS, { ...CONDITIONS, budget: amount! }, NOW);
      expect(plansOf(await chat.getChat(other, "ja"))[0]!.missing).toBe(missing);
    }
  });

  it("does not blame the budget when there are too few dishes", async () => {
    const everyMeal = { ...CONDITIONS, lunchDays: PREFS.lunchDays, dinnerDays: PREFS.lunchDays, budget: 2000 };
    await db()`
      insert into offers (menu_id, pickup_start, capacity)
      select id, ${new Date(`${MONDAY}T17:00:00+09:00`)}::timestamptz + make_interval(days => day), 20
      from menus, generate_series(0, 4) as day
      on conflict do nothing`;
    await chat.searchByPanel(userId, PREFS, everyMeal, NOW);
    const [request, result] = await chat.getChat(userId, "ja");
    expect(textOf(request!)).toContain("月〜金の昼と月〜金の夜、");
    expect(textOf(result!)).toContain("昼ごはんと夜ごはんを6食選びました。");
    // At most 3 shops. Without shrimp, 3 shops with 2 dishes each make 6
    expect(plansOf([result!])[0]!.missing).toBe(4);
    expect(textOf(result!)).toContain("4食分は、料理の種類が足りません");
    expect(textOf(result!)).not.toContain("増やせます");
  });

  it("answers with text only when nothing matches", async () => {
    await chat.searchByPanel(userId, PREFS, { ...CONDITIONS, mode: "items", budget: 500 }, NOW);
    await chat.searchByPanel(userId, PREFS, { ...CONDITIONS, budget: 500 }, NOW);
    const entries = await chat.getChat(userId, "ja");
    expect(entries.map((e) => e.kind)).toEqual(["request", "no-result", "request", "no-result"]);
    expect(textOf(entries[1]!)).toContain("1品の予算を880円にすると見つかります。");
  });
});

describe("the eight panel conditions", () => {
  const PLAIN: Preferences = { ...PREFS, excludedAllergens: [] };
  const ITEMS: PanelConditions = {
    ...CONDITIONS, mode: "items", budget: 1200, kind: "any", goal: "balance", maxEffort: "cook",
  };
  const search = async (panel: Partial<PanelConditions>, prefs = PLAIN) => {
    await chat.searchByPanel(userId, prefs, { ...ITEMS, ...panel }, EARLY);
    return (await chat.getChat(userId, "ja")).at(-1)!;
  };
  const found = (entry: ChatEntry) => (entry.kind === "items" ? entry.results.offers : []);

  it("leaves out items above the effort limit and offers all four levels within it", async () => {
    const levels = async (maxEffort: PanelConditions["maxEffort"]) =>
      [...new Set(found(await search({ maxEffort })).map((o) => o.level))].sort();
    expect(await levels("none")).toEqual([4]);
    expect(await levels("heat")).toEqual([2, 3, 4]);
    expect(await levels("cook")).toEqual([1, 2, 3, 4]);
  });

  it("filters by receiving method. Either prefers the saved method for fresh meals and never repeats a dish", async () => {
    const pickup = found(await search({ method: "pickup" }));
    expect(pickup.length).toBeGreaterThan(0);
    expect(pickup.every((o) => o.method === "pickup" && o.level === 4)).toBe(true);
    const delivery = found(await search({ method: "delivery" }));
    expect(delivery.every((o) => o.method === "delivery")).toBe(true);
    // Kitamachi Kitchen does not deliver
    expect(delivery.some((o) => o.providerName === "北町キッチン")).toBe(false);

    const either = found(await search({ method: "any" }, { ...PLAIN, freshMethod: "delivery" }));
    expect(new Set(either.map((o) => o.menuId)).size).toBe(either.length);
    const fresh = either.filter((o) => o.level === 4);
    expect(fresh.every((o) => (o.method === "pickup") === (o.providerName === "北町キッチン"))).toBe(true);
  });

  it("applies the receiving method and effort limit to plans, even after adjusting", async () => {
    const entry = await search({ mode: "plan", budget: 1200, method: "pickup", maxEffort: "cook" });
    const [plan] = plansOf([entry]);
    expect(await proposals.tunePlan(userId, PLAIN, plan!.proposalId, "price", EARLY)).toBeNull();
    const [tuned] = plansOf([(await chat.getChat(userId, "ja")).at(-1)!]);
    for (const p of [plan!, tuned!]) {
      expect(p.meals.flatMap((m) => m.dishes).every((d) => d.method === "pickup")).toBe(true);
    }
  });

  it("uses only the saved receiving method for suggestions", async () => {
    await db()`update offers set status = 'stopped' where method = 'pickup' and pickup_start::date = ${MONDAY}::date`;
    try {
      await chat.ensureWeeklySuggestion(userId, { ...PLAIN, maxEffort: "none" }, EARLY);
      const [plan] = plansOf(await chat.getChat(userId, "ja"));
      expect(plan!.meals.flatMap((m) => m.dishes).every((d) => d.method === "pickup")).toBe(true);
    } finally {
      await db()`update offers set status = 'open'`;
    }
  });

  it.each([
    ["effort limit", { maxEffort: "none", method: "any" }, { type: "effort", effort: "heat" }],
    ["receiving method", { maxEffort: "cook", method: "pickup" }, { type: "method" }],
  ] as const)("says how many meals loosening the %s adds, and it really does", async (_, tight, expected) => {
    const strict = { mode: "plan", budget: 1000, lunchDays: [0, 1, 2, 3, 4], dinnerDays: [0, 1, 2, 3, 4], ...tight,
    } satisfies Partial<PanelConditions>;
    const entry = await search(strict);
    if (entry.kind !== "proposal") throw new Error("There is no plan");
    const { loosenings } = entry.shortage!;
    expect(loosenings).toMatchObject([expected]);
    const change = expected.type === "effort" ? { maxEffort: expected.effort } : { method: "any" as const };
    const [more] = plansOf([await search({ ...strict, ...change })]);
    expect(entry.plan.missing - more!.missing).toBe(loosenings![0]!.count);
  });

  it("names one condition to loosen when no item is found", async () => {
    // Up to 700 yen. Fresh meals start at 750 yen even with pickup, but the white fish set fits
    const entry = await search({ kind: "western", budget: 700, maxEffort: "none", method: "pickup" });
    expect(entry.kind).toBe("no-result");
    expect(textOf(entry)).toContain("1品の予算を780円にすると見つかります。");
    await db()`update menus set status = 'stopped' where name = '豆腐ハンバーグ弁当'`;
    try {
      const again = await search({ kind: "western", budget: 700, maxEffort: "none" });
      expect(textOf(again)).toContain("手間の上限を「温めるだけ」にすると、1件増やせます。");
    } finally {
      await db()`update menus set status = 'published' where name = '豆腐ハンバーグ弁当'`;
    }
  });
});

describe("getChat", () => {
  it("shows only the latest version, at the price when proposed", async () => {
    await chat.ensureWeeklySuggestion(userId, PREFS, NOW);
    const [first] = plansOf(await chat.getChat(userId, "ja"));
    const kept = first!.meals[0]!;
    await db()`update proposals set status = 'superseded' where id = ${first!.proposalId}`;
    const [second] = await db()<{ id: string }[]>`
      insert into proposals (group_id, version, user_id, source, week_start, conditions)
      select group_id, 2, user_id, source, week_start, conditions
      from proposals where id = ${first!.proposalId} returning id`;
    await db()`insert into proposal_lines (proposal_id, offer_id, eat_date, meal_time, price, score)
      values (${second!.id}, ${kept.dishes[0]!.id}, ${kept.date}::date, ${kept.mealTime}, 123, 50)`;
    const plans = plansOf(await chat.getChat(userId, "ja"));
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({ proposalId: second!.id, status: "proposed", total: 123, missing: 4 });
  });

  it("stores text as is and points to the panel, invisible to others", async () => {
    const text = "  水曜は魚\n<b>'; drop table--</b> 🍱 ";
    await chat.sendText(userId, text);
    const entries = await chat.getChat(userId, "ja");
    expect(entries.map((e) => [e.role, e.kind])).toEqual([["user", "text"], ["system", "guide"]]);
    expect(textOf(entries[0]!)).toBe(text);
    expect(await chat.getChat(await newUser(), "ja")).toEqual([]);
  });

  it("shows past conversations in the chosen language, including dish and allergen names", async () => {
    await chat.ensureWeeklySuggestion(userId, PREFS, NOW);
    await chat.searchByPanel(userId, PREFS, { ...CONDITIONS, budget: 800 }, NOW);
    await chat.searchByPanel(userId, PREFS, { ...CONDITIONS, mode: "items", budget: 890 }, NOW);
    await chat.searchByPanel(userId, PREFS, { ...CONDITIONS, mode: "items", budget: 500 }, NOW);
    await chat.sendText(userId, "I want fish");
    const entries = await chat.getChat(userId, "en");
    const texts = entries.map((entry) => entryText(entry, en, { none: "Ready to eat", heat: "Just reheat", cook: "Cook at home" }));
    expect(texts[0]).toContain("Here are 5 meals (lunch) for the week of");
    // An updated suggestion is one plan, so its text shows the budget it has now
    expect(texts[0]).toMatch(/each up to ¥800\. Excluded allergens: Shrimp\./);
    expect(texts[1]).toBe("Find a meal plan: Mon–Fri lunch, up to ¥800 per meal, effort up to “Ready to eat”, fish, low in salt");
    const names = plansOf(entries).flatMap((plan) => plan.meals.flatMap((m) => m.dishes.map((d) => d.name)));
    expect([...texts, ...names].join()).not.toMatch(/[ぁ-んァ-ヶ一-龠]/);
  });

  it("shows the shop's own name for dishes without a translation", async () => {
    await db()`update menus set name_translations = '{}' where name = 'さばの塩焼き弁当'`;
    await chat.searchByPanel(userId, PREFS, { ...CONDITIONS, mode: "items", budget: 900 }, NOW);
    const [, result] = await chat.getChat(userId, "en");
    if (result?.kind !== "items") throw new Error("There is no items card");
    expect(result.results.offers.map((o) => o.name).sort()).toEqual([
      "Salmon and mixed grain bento", "さばの塩焼き弁当",
    ]);
  });
});

describe("plans with several dishes and adjustments", () => {
  const HOME: Preferences = { ...PREFS, excludedAllergens: [], maxEffort: "cook", mealBudget: 1200 };
  const suggest = async (prefs: Preferences = HOME) => {
    await chat.ensureWeeklySuggestion(userId, prefs, EARLY);
    return (await current())!;
  };
  const current = async (user = userId) => plansOf(await chat.getChat(user, "ja"))[0];
  const tune = (plan: Plan, by: Priority, prefs = HOME) => proposals.tunePlan(userId, prefs, plan.proposalId, by, EARLY);
  const minutes = (plan: Plan) =>
    plan.meals.flatMap((m) => m.dishes).reduce((sum, d) => sum + d.homeMinutes, 0);

  it("counts each delivery fee once and keeps each meal within budget", async () => {
    const plan = await suggest();
    const fees = new Map(plan.meals.flatMap((m) => m.dishes).filter((d) => d.method === "delivery")
      .map((d) => [d.providerId, d.shippingFee]));
    expect(fees.size).toBeGreaterThan(0);
    expect(plan.shipping).toBe([...fees.values()].reduce((a, b) => a + b, 0));
    expect(plan.total).toBe(plan.meals.reduce((sum, m) => sum + m.price, 0) + plan.shipping);
    expect(plan.meals.every((m) => m.price <= 1200)).toBe(true);
    expect(plan.missing).toBe(0);
  });

  it("never offers items above the effort limit, even as candidates", async () => {
    const plan = await suggest({ ...HOME, maxEffort: "none" });
    expect(plan.meals.every((m) => m.dishes.every((d) => d.level === 4))).toBe(true);
    const [meal] = plan.meals;
    const editor = await proposals.getMealEditor(userId, HOME, plan.proposalId, meal!, "ja", EARLY);
    expect(editor!.offers.every((o) => o.level === 4)).toBe(true);
  });

  it.each(["price", "ease", "quality"] as const)("makes a new version for %s and finally finds nothing further", async (by) => {
    let plan = await suggest();
    for (let i = 0; i < 30; i++) {
      expect(await tune(plan, by)).toBeNull();
      const next = (await current())!;
      if (next.proposalId === plan.proposalId) break;
      expect(next.notice).toMatchObject({ action: by, found: true, priceDiff: next.total - plan.total, minutesDiff: minutes(next) - minutes(plan) });
      if (by === "price") expect(next.total).toBeLessThan(plan.total);
      if (by === "ease") expect(minutes(next)).toBeLessThan(minutes(plan));
      expect(next.meals.every((m) => m.price <= 1200)).toBe(true);
      expect(next.meals).toHaveLength(plan.meals.length);
      plan = next;
    }
    expect((await current())!.notice).toEqual({ action: by, found: false });
    expect(await chat.getChat(userId, "ja")).toHaveLength(1);
  });

  it("does not change old versions, other people's proposals or skipped ones", async () => {
    const plan = await suggest();
    const slot = plan.meals[0]!;
    const other = await newUser();
    expect(await proposals.tunePlan(other, HOME, plan.proposalId, "price", EARLY)).toBe("stale");
    expect(await proposals.savePlan(other, plan.proposalId, true)).toBe("stale");
    expect(await proposals.removeMeal(other, plan.proposalId, slot)).toBe("stale");
    expect(await proposals.getMealEditor(other, HOME, plan.proposalId, slot, "ja", EARLY)).toBeNull();
    expect((await current())!.proposalId).toBe(plan.proposalId);

    expect(await proposals.removeMeal(userId, plan.proposalId, slot)).toBeNull();
    expect(await tune(plan, "price")).toBe("stale");
    const next = (await current())!;
    expect([next.meals.length, next.missing, next.notice]).toMatchObject([4, 1, { action: "remove", found: true }]);
    await proposals.dismissPlan(userId, next.proposalId);
    expect(await proposals.savePlan(userId, next.proposalId, true)).toBe("stale");
  });

  it("advances one version even when pressed twice at once", async () => {
    const plan = await suggest();
    const results = await Promise.all([1, 2].map(() => proposals.removeMeal(userId, plan.proposalId, plan.meals[0]!)));
    expect(results.toSorted()).toEqual([null, "stale"].toSorted());
    expect((await current())!.meals).toHaveLength(4);
  });

  it("replaces a meal with the chosen dishes, but refuses unavailable, excluded or over-budget ones", async () => {
    const plan = await suggest();
    const slot = plan.meals[0]!;
    const { offers } = (await proposals.getMealEditor(userId, HOME, plan.proposalId, slot, "ja", EARLY))!;
    const id = (name: string) => offers.find((o) => o.name === name)!.id;
    const replace = (ids: string[], prefs = HOME, p = plan) =>
      proposals.replaceMeal(userId, prefs, p.proposalId, slot, ids, EARLY);
    const black = id("銀だらの西京漬け");
    expect(await replace([id("五目ひじき煮")])).toBe("unavailable");
    expect(await replace([plan.meals[1]!.dishes[0]!.id, crypto.randomUUID()])).toBe("unavailable");
    expect(await replace([black], { ...HOME, excludedAllergens: ["soy"] })).toBe("unavailable");
    expect((await current())!.proposalId).toBe(plan.proposalId);

    expect(await replace([black, id("雑穀ごはん")])).toBeNull();
    const next = (await current())!;
    expect(next.meals[0]).toMatchObject({ date: slot.date, price: 1120 });
    expect(next.meals[0]!.dishes.map((d) => d.name)).toEqual(["銀だらの西京漬け", "雑穀ごはん"]);
    expect(next.meals[0]!.dishes[0]!.cookingSteps).toHaveLength(3);
    expect(next.meals.slice(1)).toEqual(plan.meals.slice(1));

    await db()`update proposals set conditions = conditions || '{"mealBudget": 900}' where id = ${next.proposalId}`;
    expect(await replace([black], HOME, next)).toBe("budget");
  });

  it("does not adjust while a meal conflicts with a newly excluded allergen", async () => {
    const plan = await suggest();
    expect(await tune(plan, "price", { ...HOME, excludedAllergens: ["soy"] })).toBe("unavailable");
  });

  it("keeps the saved state in new versions and records the actions", async () => {
    const plan = await suggest();
    await proposals.savePlan(userId, plan.proposalId, true);
    expect(await current()).toMatchObject({ saved: true, notice: { action: "save" } });
    await proposals.removeMeal(userId, plan.proposalId, plan.meals[0]!);
    const next = (await current())!;
    expect(next.saved).toBe(true);
    await proposals.savePlan(userId, next.proposalId, false);
    expect((await current())!.saved).toBe(false);
    const events = await db()<{ action: string }[]>`
      select action from proposal_events e join proposals p on p.id = e.proposal_id
      where p.user_id = ${userId} order by e.id`;
    expect(events.map((e) => e.action)).toEqual(["save", "remove", "unsave"]);
    await expect(db()`update proposal_events set action = 'edit'`).rejects.toThrow("append-only");
  });
});

describe("without questions", () => {
  it("shows a week from the settings and stores nothing", async () => {
    const count = async () => (await db()`select (select count(*) from proposals)::int as p, (select count(*) from chat_messages)::int as c`)[0];
    const before = await count();
    const plan = await chat.previewWeek(PREFS, "en", NOW);
    expect(plan).toMatchObject({ weekStart: MONDAY, missing: 0, conditions: { budget: 900 } });
    expect(plan!.meals.every((m) => m.price <= 900)).toBe(true);
    expect(plan!.meals.flatMap((m) => m.dishes).some((d) => d.allergens.includes("shrimp"))).toBe(false);
    expect(await count()).toEqual(before);

    // Pressing the button stores the same week
    const id = await chat.searchByPanel(userId, PREFS, chat.weeklyConditions(PREFS), NOW);
    const [stored] = plansOf(await chat.getChat(userId, "en"));
    expect(stored).toMatchObject({ proposalId: id, total: plan!.total });
    expect(stored!.meals.map((m) => m.dishes)).toEqual(plan!.meals.map((m) => m.dishes));
  });

  it("follows changed preferences, but keeps a saved suggestion unless it has an excluded allergen", async () => {
    const prefs = { ...PREFS, mealBudget: 1600 };
    const lastPlan = async () => plansOf(await chat.getChat(userId, "ja")).at(-1)!;
    const follow = (change: Partial<Preferences>) => chat.followPreferences(userId, { ...prefs, ...change }, change, EARLY);
    await chat.searchByPanel(userId, prefs, { ...chat.weeklyConditions(prefs), kind: "fish" }, EARLY);
    const first = await lastPlan();
    await follow({ suggestionsEnabled: false });
    await follow({ excludedAllergens: prefs.excludedAllergens });
    expect((await lastPlan()).proposalId).toBe(first.proposalId);

    await follow({ lunchDays: [0, 2], mealBudget: 1000 });
    const next = await lastPlan();
    expect(next).toMatchObject({ groupId: first.groupId, conditions: { lunchDays: [0, 2], budget: 1000, kind: "fish" } });
    expect(next.meals).toHaveLength(2);
    expect(next.meals.every((m) => m.price <= 1000)).toBe(true);

    await proposals.savePlan(userId, next.proposalId, true);
    await follow({ mealBudget: 1200 });
    expect((await lastPlan()).proposalId).toBe(next.proposalId);
    const allergen = next.meals.flatMap((m) => m.dishes).flatMap((d) => d.allergens)[0]!;
    await follow({ excludedAllergens: [allergen] });
    const added = await lastPlan();
    expect(added.groupId).not.toBe(next.groupId);
    expect(added.meals.flatMap((m) => m.dishes).some((d) => d.allergens.includes(allergen))).toBe(false);
  });
});

describe("budgets from before the price per meal", () => {
  it("reads an old plan with a limit per meal that its own meals fit", async () => {
    await chat.ensureWeeklySuggestion(userId, { ...PREFS, mealBudget: 1600 }, EARLY);
    const [plan] = plansOf(await chat.getChat(userId, "ja"));
    const priciest = Math.max(...plan!.meals.map((m) => m.price));
    const old = async (weekly: number) => {
      await db()`update proposals set conditions = (conditions - 'mealBudget') || jsonb_build_object('budget', ${weekly}::int) where id = ${plan!.proposalId}`;
      return plansOf(await chat.getChat(userId, "ja"))[0]!.conditions.budget;
    };
    expect(await old(7600)).toBe(1600);
    expect(await old(2000)).toBe(priciest);
    expect(await proposals.removeMeal(userId, plan!.proposalId, plan!.meals[0]!, EARLY)).toBeNull();
    // The next version is stored in the new form
    const [next] = plansOf(await chat.getChat(userId, "ja"));
    const [row] = await db()`select conditions ->> 'mealBudget' as meal, conditions ->> 'budget' as week from proposals where id = ${next!.proposalId}`;
    expect(row).toEqual({ meal: String(priciest), week: String(priciest * 5) });
  });

  it("keeps the weekly budget of the preferences filled, and follows one that older code changed", async () => {
    const { getPreferences, savePreferences } = await import("@/lib/preferences");
    await savePreferences(userId, PREFS);
    expect((await db()`select weekly_budget, meal_budget from preferences where user_id = ${userId}`)[0]).toEqual({ weeklyBudget: 4500, mealBudget: 900 });
    expect(await getPreferences(userId)).toEqual(PREFS);
    await db()`update preferences set weekly_budget = 6000 where user_id = ${userId}`;
    expect((await getPreferences(userId))!.mealBudget).toBe(1200);
    await db()`update preferences set weekly_budget = 3500, meal_budget = null where user_id = ${userId}`;
    expect((await getPreferences(userId))!.mealBudget).toBe(700);
  });
});

describe("hints", () => {
  const HOME: Preferences = { ...PREFS, excludedAllergens: [], maxEffort: "cook", mealBudget: 1600 };
  const last = async () => (await chat.getChat(userId, "ja")).at(-1)!;
  const start = async (prefs = HOME) => {
    await chat.ensureWeeklySuggestion(userId, prefs, EARLY);
    return plansOf(await chat.getChat(userId, "ja"))[0]!;
  };
  /** An item outside the plan that is offered in its week */
  const itemFor = async (plan: Plan, test: (o: Offer) => boolean) => {
    const { findWeekOffers } = await import("@/lib/offers");
    const all = await findWeekOffers(HOME, { maxEffort: "cook", method: "any", freshMethod: "pickup" }, plan.weekStart, EARLY, "ja");
    const inPlan = plan.meals.flatMap((m) => m.dishes.map((d) => d.menuId));
    return all.find((o) => !inPlan.includes(o.menuId) && test(o))!;
  };
  const bento = (plan: Plan) => itemFor(plan, (o) => o.level === 4 && o.allergens.length > 0 && o.mealTime === "lunch" && o.method === "pickup"
    && plan.meals.some((m) => m.date === o.pickupDate));
  const menusOf = (plan: Plan) => plan.meals.flatMap((m) => m.dishes.map((d) => d.menuId));

  it("changes only what a one-tap week says", () => {
    expect(applyWeek(CONDITIONS, "save")).toEqual({ ...CONDITIONS, priorities: ["price"] });
    expect(applyWeek(CONDITIONS, "light")).toEqual({ ...CONDITIONS, goal: "kcal" });
    expect(applyWeek({ ...CONDITIONS, maxEffort: "cook" }, "busy")).toEqual({ ...CONDITIONS, priorities: ["ease"], maxEffort: "heat" });
    expect(applyWeek(CONDITIONS, "busy").maxEffort).toBe("none");
  });

  it("takes everything else from the last search, with the saved budget after an item search", async () => {
    await chat.searchByPanel(userId, HOME, { ...CONDITIONS, mode: "items", budget: 900, kind: "any" }, EARLY);
    await chat.searchWeek(userId, HOME, "light", EARLY);
    const entries = await chat.getChat(userId, "ja");
    expect(textOf(entries.at(-2)!)).toBe("軽めに食べたい");
    expect(plansOf(entries)[0]!.conditions).toMatchObject({ mode: "plan", budget: 1600, goal: "kcal", maxEffort: "none" });
  });

  it("logs an adjustment as one line and answers with the change", async () => {
    const plan = await start();
    expect(await chat.tuneSuggestion(userId, HOME, plan.proposalId, "price", EARLY)).toBeNull();
    const entries = await chat.getChat(userId, "ja");
    expect(entries.map((e) => e.kind)).toEqual(["proposal", "tune", "proposal"]);
    expect(textOf(entries[1]!)).toBe("安く");
    expect(textOf(entries[2]!)).toMatch(/^提案を1食変えました。.*安くなり/);
    expect(await chat.tuneSuggestion(await newUser(), HOME, plan.proposalId, "price", EARLY)).toBe("stale");
  });

  it("puts an item in the suggestion and keeps it when the conditions change", async () => {
    const plan = await start();
    const item = await bento(plan);
    expect(await chat.addToCart(userId, HOME, item.id, EARLY)).toBe(true);
    const reply = await last();
    expect(textOf(reply)).toContain(`${item.name}を`);
    const [placed] = plansOf([reply]);
    expect(placed!.groupId).toBe(plan.groupId);
    expect(menusOf(placed!)).toContain(item.menuId);

    await chat.searchWeek(userId, HOME, "save", EARLY);
    expect(menusOf(plansOf([await last()])[0]!)).toContain(item.menuId);

    // Says what it left out once an allergen of the item is excluded
    await chat.searchByPanel(userId, { ...HOME, excludedAllergens: item.allergens.slice(0, 1) }, { ...CONDITIONS, budget: 1600, kind: "any", maxEffort: "cook" }, EARLY);
    const entry = await last();
    expect(menusOf(plansOf([entry])[0]!)).not.toContain(item.menuId);
    expect(entry).toMatchObject({ leftOut: [item.name] });
  });

  it("says why an item does not fit and leaves the suggestion alone", async () => {
    const plan = await start();
    const item = await bento(plan);
    const problem = async (id: string, prefs = HOME, now = EARLY) => {
      await chat.addToCart(userId, prefs, id, now);
      const entry = await last();
      return entry.kind === "not-placed" ? entry.problem : entry.kind;
    };
    const allergic = await itemFor(plan, (o) => o.allergens.length > 0);
    expect(await problem(allergic.id, { ...HOME, excludedAllergens: allergic.allergens })).toBe("excluded");
    expect(await problem(plan.meals[0]!.dishes[0]!.id)).toBe("already");
    await db()`update proposals set conditions = conditions || '{"mealBudget": 100}' where id = ${plan.proposalId}`;
    expect(await problem(item.id)).toBe("budget");
    await db()`update proposals set conditions = conditions || '{"mealBudget": 1600, "maxEffort": "none"}' where id = ${plan.proposalId}`;
    expect(await problem((await itemFor(plan, (o) => o.needsCooking)).id)).toBe("conditions");
    expect(plansOf(await chat.getChat(userId, "ja"))[0]!.proposalId).toBe(plan.proposalId);
    expect(await chat.addToCart(userId, HOME, crypto.randomUUID(), EARLY)).toBe(false);
  });

  it("builds a week around an item when there is no suggestion, and never reads text", async () => {
    await chat.sendText(userId, "魚を多めに");
    const other = await start();
    const item = await bento(other);
    userId = await newUser();
    await chat.sendText(userId, "肉は抜いて");
    expect(await chat.getChat(userId, "ja")).toMatchObject([{ kind: "text" }, { kind: "guide" }]);
    await chat.addToCart(userId, HOME, item.id, EARLY);
    const entries = await chat.getChat(userId, "ja");
    expect(entries.map((e) => e.kind)).toEqual(["text", "guide", "cart", "proposal"]);
    expect(menusOf(plansOf(entries)[0]!)).toContain(item.menuId);
  });
});

describe("adding an item to a plan", () => {
  it("shows only the days that fit, and the item can be added there", async () => {
    const prefs = { ...PREFS, mealBudget: 1600 };
    await chat.searchByPanel(userId, prefs, { ...CONDITIONS, budget: 1600, maxEffort: "heat", kind: "any" }, EARLY);
    const [plan] = plansOf(await chat.getChat(userId, "ja"));
    const offers = await import("@/lib/offers");
    const all = await offers.findWeekOffers(prefs, { maxEffort: "cook", method: "any", freshMethod: "pickup" }, MONDAY, EARLY, "ja");
    const inPlan = new Set(plan!.meals.flatMap((m) => m.dishes.map((d) => d.menuId)));

    // Items above the effort limit fit no day
    const raw = all.find((o) => o.needsCooking)!;
    expect(await proposals.getPlacements(userId, prefs, raw.menuId, "ja", EARLY)).toEqual([]);

    const bento = all.find((o) => o.level === 4 && !inPlan.has(o.menuId))!;
    const [placement] = await proposals.getPlacements(userId, prefs, bento.menuId, "ja", EARLY);
    expect(placement!.plan.proposalId).toBe(plan!.proposalId);

    // Leaves out excluded allergens and other people's proposals
    const excluded = { ...prefs, excludedAllergens: bento.allergens };
    expect(bento.allergens.length).toBeGreaterThan(0);
    expect(await proposals.getPlacements(userId, excluded, bento.menuId, "ja", EARLY)).toEqual([]);
    expect(await proposals.getPlacements(await newUser(), prefs, bento.menuId, "ja", EARLY)).toEqual([]);

    // The reason shown matches what happens when it is really added
    for (const menuId of new Set(all.filter((o) => o.role === "set").map((o) => o.menuId))) {
      const user = await newUser();
      await chat.searchByPanel(user, prefs, { ...CONDITIONS, budget: 1600, maxEffort: "heat", kind: "any" }, EARLY);
      const [found] = await proposals.getPlacements(user, prefs, menuId, "ja", EARLY);
      if (!found) continue;
      const { meal, offerId, problem } = found.meals[0]!;
      expect(await proposals.replaceMeal(user, prefs, found.plan.proposalId, meal, [offerId], EARLY)).toBe(problem);
    }
  });

  it("shows allergen names, ingredients and cooking steps in the item details", async () => {
    const offers = await import("@/lib/offers");
    const all = await offers.findWeekOffers(PREFS, { maxEffort: "cook", method: "any", freshMethod: "pickup" }, MONDAY, EARLY, "en");
    const raw = all.find((o) => o.needsCooking)!;
    const details = await offers.getOfferDetails(raw.id, "en");
    expect(details!.cookingSteps.length).toBeGreaterThan(0);
    expect(details!.allergenNames).toHaveLength(raw.allergens.length);
    expect(details).toMatchObject({ ingredients: expect.any(String), providerAddress: expect.any(String) });
    expect(await offers.getOfferDetails(crypto.randomUUID(), "en")).toBeNull();
  });
});
