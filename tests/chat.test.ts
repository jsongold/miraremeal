import { existsSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type * as Chat from "@/lib/chat";
import { addDays, jstDate, mondayOf } from "@/lib/dates";
import type { db as Db } from "@/lib/db";
import type * as Drafts from "@/lib/order-draft";
import type * as Proposals from "@/lib/proposals";
import type { Level, Offer, Preferences, SearchConditions, Taps } from "@/lib/types";
import { resetDatabase } from "../scripts/reset";
import { storedPlans, storePlan } from "./stored-plans";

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
const NO_TAPS: Taps = { levels: [], kinds: [], swapped: [], allergensAnswered: false };
const CONDITIONS: SearchConditions = {
  freshMethod: "pickup",
  mode: "plan", lunchDays: [0, 1, 2, 3, 4], dinnerDays: [], budget: 900, kinds: [], goal: "salt",
  maxEffort: "none", priorities: [], method: "any",
};

/** Before the deadline of items that arrive on Sunday */
const EARLY = new Date(`${addDays(MONDAY, -5)}T09:00:00+09:00`);

let chat: typeof Chat;
let proposals: typeof Proposals;
let drafts: typeof Drafts;
let db: typeof Db;
let userId: string;

async function newUser(): Promise<string> {
  const email = `${crypto.randomUUID()}@example.com`;
  const [user] = await db()<{ id: string }[]>`insert into profiles (email) values (${email}) returning id`;
  return user!.id;
}

beforeAll(async () => {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL is not set");
  await resetDatabase(url);
  process.env.DATABASE_URL = url;
  chat = await import("@/lib/chat");
  proposals = await import("@/lib/proposals");
  drafts = await import("@/lib/order-draft");
  ({ db } = await import("@/lib/db"));
});
beforeEach(async () => {
  userId = await newUser();
});
afterAll(async () => {
  await db?.().end();
});

describe("the set in Plan", () => {
  const mainsOf = (meals: { dishes: Offer[] }[]) => meals.map((meal) => meal.dishes[0]!.menuId);
  const plan = (prefs = PREFS, taps: Partial<Taps> = {}, now = NOW, picked = chat.NOTHING_PICKED) =>
    chat.planWeek(prefs, { ...NO_TAPS, ...taps }, picked, "ja", now);

  it("fills the week within the price and the allergens, and stores nothing", async () => {
    const { meals, wanted, shortage } = await plan();
    expect([wanted, shortage]).toEqual([5, null]);
    expect(meals.map((m) => m.date)).toEqual([0, 1, 2, 3, 4].map((d) => addDays(MONDAY, d)));
    expect(meals.flatMap((m) => m.dishes).some((d) => d.allergens.includes("shrimp"))).toBe(false);
    expect(meals.every((m) => m.price <= 900)).toBe(true);
    expect((await plan()).meals).toEqual(meals);
    expect((await plan({ ...PREFS, excludedAllergens: ["soy", "milk"] })).meals).toEqual([]);
    expect((await plan({ ...PREFS, areaId: "elsewhere" })).meals).toEqual([]);
  });

  it("moves to the next complete week once Monday's deadline has passed", async () => {
    const { meals } = await plan(PREFS, {}, DEADLINE);
    expect(meals[0]!.date).toBe(addDays(MONDAY, 7));
    expect(meals.every((m) => m.dishes.every((d) => d.orderDeadline > DEADLINE))).toBe(true);
  });

  it("prefers a later complete week over an earlier one that only looks full slot by slot", async () => {
    // Every day of the first week has a candidate, but all share one main dish, which is allowed once a week
    await db()`update offers set status = 'stopped'
      where (pickup_start at time zone 'Asia/Tokyo')::date between ${MONDAY}::date and ${addDays(MONDAY, 6)}::date
        and menu_id <> (select id from menus where name = 'そぼろ三色弁当')`;
    try {
      const { meals, shortage } = await plan({ ...PREFS, maxEffort: "none" });
      expect([meals[0]!.date, shortage]).toEqual([addDays(MONDAY, 7), null]);
    } finally {
      await db()`update offers set status = 'open'`;
    }
  });

  it("suggests the lowest price per meal that really adds meals", async () => {
    const at = (mealBudget: number) => plan({ ...PREFS, maxEffort: "none", mealBudget });
    const { shortage } = await at(800);
    const { missing, raise } = shortage!;
    expect(missing).toBeGreaterThan(0);
    expect((await at(raise!.budget)).shortage?.missing ?? 0).toBe(missing - raise!.count);
    expect((await at(raise!.budget - 100)).shortage!.missing).toBe(missing);
  });

  it("does not blame the budget when there are too few dishes", async () => {
    const everyMeal = { ...PREFS, maxEffort: "none", dinnerDays: PREFS.lunchDays, mealBudget: 2000 } as const;
    // At most 3 shops. Without shrimp, 3 shops with 2 dishes each make 6
    expect((await plan(everyMeal)).shortage).toMatchObject({ missing: 4, overBudget: 0, raise: null, noVariety: 4 });
  });

  it("follows the chosen types of food and product", async () => {
    const rich = { ...PREFS, mealBudget: 1600 };
    const fish = await plan(rich, { kinds: ["fish"] }, EARLY);
    expect(fish.meals.length).toBeGreaterThan(0);
    expect(fish.meals.every((m) => m.dishes[0]!.kind === "fish")).toBe(true);
    const single = await plan({ ...rich, maxEffort: "none" }, { levels: [2] }, EARLY);
    expect(single.meals.length).toBeGreaterThan(0);
    expect(single.meals.every((m) => m.dishes[0]!.level === 2 && m.dishes.some((d) => d.role === "side"))).toBe(true);
  });

  it("swaps every time for a set that is as big, and comes back when the dishes run out", async () => {
    let taps = NO_TAPS;
    const seen = new Set<string>();
    for (let i = 0; i < 6; i++) {
      const before = await plan(PREFS, taps);
      const swapped = await chat.swapWeek(PREFS, taps, chat.NOTHING_PICKED, NOW);
      taps = { ...taps, swapped: swapped! };
      const after = await plan(PREFS, taps);
      expect(after.meals).toHaveLength(before.meals.length);
      expect(mainsOf(after.meals).sort()).not.toEqual(mainsOf(before.meals).sort());
      mainsOf(after.meals).forEach((id) => seen.add(id));
    }
    expect(seen.size).toBeGreaterThan(5);
    expect(await chat.swapWeek({ ...PREFS, areaId: "elsewhere" }, NO_TAPS, chat.NOTHING_PICKED, NOW)).toBeNull();
  });

  it("adds only what Orders still lacks, on free days and without repeating a dish", async () => {
    const { saveItem } = await import("@/lib/saved");
    const { savePreferences } = await import("@/lib/preferences");
    await savePreferences(userId, PREFS);
    const all = (await plan(PREFS, {}, EARLY)).meals;
    const [one, two] = all;
    const add = (meals: typeof all) => drafts.addPlaced(userId, PREFS,
      meals.map(({ date, mealTime, dishes }) => ({ slot: { date, mealTime }, offerIds: dishes.map((d) => d.id) })), EARLY);
    expect(await add([two!])).toBeNull();
    await saveItem(userId, one!.dishes[0]!.menuId, true);

    const picked = await chat.getInOrders(userId, PREFS, "ja", EARLY);
    const rest = await plan(PREFS, {}, EARLY, picked);
    expect([rest.wanted, rest.meals.length]).toEqual([3, 3]);
    expect(rest.meals.some((m) => m.date === two!.date || mainsOf([one!, two!]).includes(m.dishes[0]!.menuId))).toBe(false);
    expect(await add(rest.meals)).toBeNull();

    const full = await chat.getInOrders(userId, PREFS, "ja", EARLY);
    expect(full.meals.find((m) => m.date === two!.date)!.dishes[0]!.menuId).toBe(two!.dishes[0]!.menuId);
    expect(await plan(PREFS, {}, EARLY, full)).toMatchObject({ wanted: 0, meals: [], shortage: null });
  });
});

describe("a stored plan", () => {
  it("shows only the latest version, at the price when proposed", async () => {
    await storePlan(userId, PREFS, CONDITIONS, NOW);
    const [first] = await storedPlans(userId);
    const kept = first!.meals[0]!;
    await db()`update proposals set status = 'superseded' where id = ${first!.proposalId}`;
    const [second] = await db()<{ id: string }[]>`
      insert into proposals (group_id, version, user_id, source, week_start, conditions)
      select group_id, 2, user_id, source, week_start, conditions
      from proposals where id = ${first!.proposalId} returning id`;
    await db()`insert into proposal_lines (proposal_id, offer_id, eat_date, meal_time, price, score)
      values (${second!.id}, ${kept.dishes[0]!.id}, ${kept.date}::date, ${kept.mealTime}, 123, 50)`;
    const plans = await storedPlans(userId);
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({ proposalId: second!.id, status: "proposed", total: 123, missing: 4 });
  });

});

describe("plans with several dishes and adjustments", () => {
  const HOME: Preferences = { ...PREFS, excludedAllergens: [], maxEffort: "cook", mealBudget: 1200 };
  const suggest = async (prefs: Preferences = HOME) => {
    await storePlan(userId, prefs, chat.weeklyConditions(prefs), EARLY);
    return (await current())!;
  };
  const current = async (user = userId) => (await storedPlans(user))[0];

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

  it("does not change old versions, other people's proposals or skipped ones", async () => {
    const plan = await suggest();
    const slot = plan.meals[0]!;
    const other = await newUser();
    expect(await proposals.savePlan(other, plan.proposalId, true)).toBe("stale");
    expect(await proposals.removeMeal(other, plan.proposalId, slot)).toBe("stale");
    expect(await proposals.getMealEditor(other, HOME, plan.proposalId, slot, "ja", EARLY)).toBeNull();
    expect((await current())!.proposalId).toBe(plan.proposalId);

    expect(await proposals.removeMeal(userId, plan.proposalId, slot)).toBeNull();
    const next = (await current())!;
    expect([next.meals.length, next.missing, next.notice]).toMatchObject([4, 1, { action: "remove", found: true }]);
    await db()`update proposals set status = 'dismissed' where id = ${next.proposalId}`;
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

describe("budgets from before the price per meal", () => {
  it("reads an old plan with a limit per meal that its own meals fit", async () => {
    await storePlan(userId, PREFS, { ...CONDITIONS, budget: 1600 }, EARLY);
    const [plan] = await storedPlans(userId);
    const priciest = Math.max(...plan!.meals.map((m) => m.price));
    const old = async (weekly: number) => {
      await db()`update proposals set conditions = (conditions - 'mealBudget') || jsonb_build_object('budget', ${weekly}::int) where id = ${plan!.proposalId}`;
      return (await storedPlans(userId))[0]!.conditions.budget;
    };
    expect(await old(7600)).toBe(1600);
    expect(await old(2000)).toBe(priciest);
    expect(await proposals.removeMeal(userId, plan!.proposalId, plan!.meals[0]!, EARLY)).toBeNull();
    // The next version is stored in the new form
    const [next] = await storedPlans(userId);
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

describe("taps", () => {
  it("puts a chosen type above the effort limit, with only the work that type needs", async () => {
    const { findWeekOffers } = await import("@/lib/offers");
    const levels = async (chosen: Level[]) => [...new Set((await findWeekOffers(PREFS,
      { maxEffort: "none", method: "any", freshMethod: "pickup", taste: { likes: [], swapped: [], levels: chosen } }, MONDAY, EARLY, "ja",
    )).map((o) => o.level))].sort();
    expect([await levels([]), await levels([3]), await levels([1])]).toEqual([[4], [2, 3, 4], [1, 2, 3, 4]]);
  });

  it("puts an item in the suggestion, or says why not and leaves it alone", async () => {
    const prefs: Preferences = { ...PREFS, excludedAllergens: [], mealBudget: 1600 };
    const { findWeekOffers } = await import("@/lib/offers");
    const week = await findWeekOffers(prefs, { maxEffort: "cook", method: "any", freshMethod: "pickup" }, MONDAY, EARLY, "ja");
    await storePlan(userId, prefs, chat.weeklyConditions(prefs), EARLY);
    const [plan] = await storedPlans(userId);
    const has = (p: typeof plan, item: Offer) => p!.meals.some((m) => m.dishes.some((d) => d.menuId === item.menuId));
    const item = week.find((o) => o.level === 4 && o.mealTime === "lunch" && !has(plan, o))!;
    const add = (of: Offer, over: Partial<Preferences> = {}) => chat.addToCart(userId, { ...prefs, ...over }, of, EARLY);
    expect(await add(item, { excludedAllergens: item.allergens })).toBe("excluded");
    expect(await add(plan!.meals[0]!.dishes[0]!)).toBe("already");
    expect(await add(week.find((o) => o.needsCooking)!)).toBe("conditions");
    expect((await storedPlans(userId))[0]!.proposalId).toBe(plan!.proposalId);
    expect(await add(item)).toBeNull();
    expect(has((await storedPlans(userId))[0], item)).toBe(true);
    userId = await newUser();
    expect(await add(item)).toBeNull();
    expect(has((await storedPlans(userId))[0], item)).toBe(true);
  });

  it("keeps the taps when the preferences are saved, and ignores what older code stored", async () => {
    const { getTaps, savePreferences, saveTaps } = await import("@/lib/preferences");
    expect(await getTaps(userId)).toEqual(NO_TAPS);
    await savePreferences(userId, { ...PREFS, excludedAllergens: [] });
    expect((await getTaps(userId)).allergensAnswered).toBe(false);
    const taps: Taps = { levels: [4], kinds: ["fish"], swapped: [crypto.randomUUID()], allergensAnswered: true };
    await saveTaps(userId, taps);
    await savePreferences(userId, { ...PREFS, excludedAllergens: [], mealBudget: 700 });
    expect(await getTaps(userId)).toEqual(taps);
    await db()`update preferences set excluded_allergens = '{egg}',
      taps = '{"likes": ["x"], "avoids": ["y"], "fat": "rich", "levels": [3], "done": ["fat"]}' where user_id = ${userId}`;
    expect(await getTaps(userId)).toEqual({ ...NO_TAPS, levels: [3], allergensAnswered: true });
  });
});

describe("adding an item to a plan", () => {
  it("shows only the days that fit, and the item can be added there", async () => {
    const prefs = { ...PREFS, mealBudget: 1600 };
    await storePlan(userId, prefs, { ...CONDITIONS, budget: 1600, maxEffort: "heat" }, EARLY);
    const [plan] = await storedPlans(userId);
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
      await storePlan(user, prefs, { ...CONDITIONS, budget: 1600, maxEffort: "heat" }, EARLY);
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
