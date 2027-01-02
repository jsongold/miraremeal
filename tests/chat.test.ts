import { existsSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type * as Chat from "@/lib/chat";
import { addDays, jstDate, mondayOf } from "@/lib/dates";
import type { db as Db } from "@/lib/db";
import type * as Drafts from "@/lib/order-draft";
import type * as Proposals from "@/lib/proposals";
import type { Plan, Level, Offer, Preferences, SearchConditions, Taps } from "@/lib/types";
import { resetDatabase } from "../scripts/reset";
import { storedPlans, storePlan } from "./stored-plans";

// Sample meals cover 5 weeks from today, so dates are computed from today
const MONDAY = addDays(mondayOf(jstDate(new Date())), 7);
/** Order deadline for Monday's meals (18:00 three days before) */
const DEADLINE = new Date(`${addDays(MONDAY, -3)}T18:00:00+09:00`);
const NOW = new Date(DEADLINE.getTime() - 60_000);

const PREFS: Preferences = {
  areaId: "sample", days: [0, 1, 2, 3, 4], mealBudget: 900,
  maxEffort: "heat", priorities: [],
  excludedAllergens: ["shrimp"], nutritionGoal: "protein", receive: [], suggestionsEnabled: true,
};
const NO_TAPS: Taps = { swapped: [], allergensAnswered: false };
const CONDITIONS: SearchConditions = {
  mode: "plan", days: [0, 1, 2, 3, 4], budget: 900, kinds: [], goal: "salt",
  maxEffort: "none", priorities: [],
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
    const { meals, wanted, missing } = await plan();
    expect([wanted, missing]).toEqual([5, 0]);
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

  it("prefers a later complete week over an earlier one that only looks full day by day", async () => {
    // Every day of the first week has a candidate, but all share one main dish, which is allowed once a week
    await db()`update offers set status = 'stopped'
      where (pickup_start at time zone 'Asia/Tokyo')::date between ${MONDAY}::date and ${addDays(MONDAY, 6)}::date
        and menu_id <> (select id from menus where name = 'そぼろ三色弁当')`;
    try {
      const { meals, missing } = await plan({ ...PREFS, maxEffort: "none" });
      expect([meals[0]!.date, missing]).toEqual([addDays(MONDAY, 7), 0]);
    } finally {
      await db()`update offers set status = 'open'`;
    }
  });

  it("picks only from what was chosen in Search, also after passing over dishes without it", async () => {
    const pick = (only: Chat.Only, swapped: string[] = [], prefs = PREFS) =>
      chat.planWeek(prefs, { ...NO_TAPS, swapped }, chat.NOTHING_PICKED, "ja", EARLY, only);
    const { meals } = await pick({ kind: ["fish"], price: 1200 });
    expect(meals.length).toBeGreaterThan(0);
    expect(meals.every((m) => m.dishes[0]!.kind === "fish" && m.price <= 1200)).toBe(true);
    expect((await pick({ kind: ["fish"], price: 1200 }, mainsOf(meals))).meals).toHaveLength(meals.length);
    const single = await pick({ level: [2] }, [], { ...PREFS, maxEffort: "none" });
    expect(single.meals.length).toBeGreaterThan(0);
    expect(single.meals.every((m) => m.dishes[0]!.level === 2)).toBe(true);
  });

  it("counts the meals that have no dish left", async () => {
    const everyMeal: Preferences = { ...PREFS, maxEffort: "none", days: [0, 1, 2, 3, 4, 5, 6], mealBudget: 2000 };
    // At most 3 shops. Without shrimp, 3 shops with 2 dishes each make 6
    expect((await plan(everyMeal)).missing).toBe(1);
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

  it("counts only the days with a meal, not the likes, and may suggest a liked dish", async () => {
    const { setLike } = await import("@/lib/saved");
    const { savePreferences } = await import("@/lib/preferences");
    await savePreferences(userId, PREFS);
    const all = (await plan(PREFS, {}, EARLY)).meals;
    for (const id of mainsOf(all)) await setLike(userId, id, true);
    const liked = await plan(PREFS, {}, EARLY, await chat.getInOrders(userId, PREFS, "ja", EARLY));
    expect([liked.wanted, liked.meals.length]).toEqual([5, 5]);
    expect(mainsOf(liked.meals).some((id) => mainsOf(all).includes(id))).toBe(true);
    // One dish on three days leaves two
    const [menuId] = mainsOf(all);
    for (const { date } of all.slice(0, 3)) expect(await drafts.placeDish(userId, PREFS, menuId!, date, EARLY)).toBeNull();
    const rest = await plan(PREFS, {}, EARLY, await chat.getInOrders(userId, PREFS, "ja", EARLY));
    expect([rest.wanted, rest.meals.length]).toEqual([2, 2]);
    expect(mainsOf(rest.meals)).not.toContain(menuId);
  });

  it("recommends dishes that suit the preferences, without the ones that are known", async () => {
    const recommend = (over: Partial<Chat.InOrders> = {}, prefs = PREFS) => chat.recommendDishes(prefs, { ...chat.NOTHING_PICKED, ...over }, "ja", EARLY);
    const all = await recommend();
    expect(all.length).toBeGreaterThan(5);
    expect(new Set(all).size).toBe(all.length);
    const [liked, placed] = all as [string, string];
    const rest = await recommend({ likes: [liked], placed: [placed] });
    expect(rest.length).toBeGreaterThan(0);
    expect(rest.filter((id) => id === liked || id === placed)).toEqual([]);
    expect(await recommend({}, { ...PREFS, areaId: "elsewhere" })).toEqual([]);
  });

  it("adds only what Orders still lacks, on free days and without repeating a dish", async () => {
    const { savePreferences } = await import("@/lib/preferences");
    await savePreferences(userId, PREFS);
    const all = (await plan(PREFS, {}, EARLY)).meals;
    const two = all[1]!;
    const add = (meals: typeof all) => drafts.addPlaced(userId, PREFS,
      meals.map(({ date, dishes }) => ({ date, offerIds: dishes.map((d) => d.id) })), EARLY);
    expect(await add([two])).toBeNull();

    const rest = await plan(PREFS, {}, EARLY, await chat.getInOrders(userId, PREFS, "ja", EARLY));
    expect([rest.wanted, rest.meals.length]).toEqual([4, 4]);
    expect(rest.meals.some((m) => m.date === two.date || mainsOf([two]).includes(m.dishes[0]!.menuId))).toBe(false);
    expect(await add(rest.meals)).toBeNull();

    const full = await chat.getInOrders(userId, PREFS, "ja", EARLY);
    expect(full.meals.find((m) => m.date === two.date)!.dishes[0]!.menuId).toBe(two.dishes[0]!.menuId);
    expect(await plan(PREFS, {}, EARLY, full)).toMatchObject({ wanted: 0, meals: [], missing: 0 });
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
      values (${second!.id}, ${kept.dishes[0]!.id}, ${kept.date}::date, 'lunch', 123, 50)`;
    const plans = await storedPlans(userId);
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({ proposalId: second!.id, status: "proposed", total: 123, missing: 4 });
  });

  it("reads an older lunch and dinner as one day, and hides only the one with a stopped dish", async () => {
    await storePlan(userId, PREFS, CONDITIONS, NOW);
    const [{ proposalId, meals, total }] = await storedPlans(userId) as [Plan];
    const [first, second] = meals;
    await db()`update proposal_lines set eat_date = ${first!.date}::date, meal_time = 'dinner'
      where proposal_id = ${proposalId} and eat_date = ${second!.date}::date`;
    const [merged] = await storedPlans(userId);
    expect(merged).toMatchObject({ total, gone: 0 });
    expect(merged!.meals[0]!.dishes).toHaveLength(first!.dishes.length + second!.dishes.length);
    await db()`update offers set status = 'stopped' where id = ${second!.dishes[0]!.id}`;
    try {
      const [left] = await storedPlans(userId);
      expect(left!.meals[0]!.dishes.map((d) => d.id)).toEqual(first!.dishes.map((d) => d.id));
      expect(left!.gone).toBe(second!.dishes.length);
    } finally {
      await db()`update offers set status = 'open'`;
    }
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
    const editor = await proposals.getMealEditor(userId, HOME, plan.proposalId, meal!.date, "ja", EARLY);
    expect(editor!.offers.every((o) => o.level === 4)).toBe(true);
  });

  it("does not change old versions, other people's proposals or skipped ones", async () => {
    const plan = await suggest();
    const { date } = plan.meals[0]!;
    const other = await newUser();
    expect(await proposals.savePlan(other, plan.proposalId, true)).toBe("stale");
    expect(await proposals.removeMeal(other, plan.proposalId, date)).toBe("stale");
    expect(await proposals.getMealEditor(other, HOME, plan.proposalId, date, "ja", EARLY)).toBeNull();
    expect((await current())!.proposalId).toBe(plan.proposalId);

    expect(await proposals.removeMeal(userId, plan.proposalId, date)).toBeNull();
    const next = (await current())!;
    expect([next.meals.length, next.missing, next.notice]).toMatchObject([4, 1, { action: "remove", found: true }]);
    await db()`update proposals set status = 'dismissed' where id = ${next.proposalId}`;
    expect(await proposals.savePlan(userId, next.proposalId, true)).toBe("stale");
  });

  it("advances one version even when pressed twice at once", async () => {
    const plan = await suggest();
    const results = await Promise.all([1, 2].map(() => proposals.removeMeal(userId, plan.proposalId, plan.meals[0]!.date)));
    expect(results.toSorted()).toEqual([null, "stale"].toSorted());
    expect((await current())!.meals).toHaveLength(4);
  });

  it("replaces a meal with the chosen dishes, but refuses unavailable, excluded or over-budget ones", async () => {
    const plan = await suggest();
    const { date } = plan.meals[0]!;
    const { offers } = (await proposals.getMealEditor(userId, HOME, plan.proposalId, date, "ja", EARLY))!;
    const id = (name: string) => offers.find((o) => o.name === name)!.id;
    const replace = (ids: string[], prefs = HOME, p = plan) =>
      proposals.replaceMeal(userId, prefs, p.proposalId, date, ids, EARLY);
    const black = id("銀だらの西京漬け");
    expect(await replace([id("五目ひじき煮")])).toBe("unavailable");
    expect(await replace([plan.meals[1]!.dishes[0]!.id, crypto.randomUUID()])).toBe("unavailable");
    expect(await replace([black], { ...HOME, excludedAllergens: ["soy"] })).toBe("unavailable");
    expect((await current())!.proposalId).toBe(plan.proposalId);

    expect(await replace([black, id("雑穀ごはん")])).toBeNull();
    const next = (await current())!;
    expect(next.meals[0]).toMatchObject({ date, price: 1120 });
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
    await proposals.removeMeal(userId, plan.proposalId, plan.meals[0]!.date);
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
    expect(await proposals.removeMeal(userId, plan!.proposalId, plan!.meals[0]!.date, EARLY)).toBeNull();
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
      { maxEffort: "none", taste: { likes: [], swapped: [], levels: chosen } }, MONDAY, EARLY, "ja",
    )).map((o) => o.level))].sort();
    expect([await levels([]), await levels([3]), await levels([1])]).toEqual([[4], [2, 3, 4], [1, 2, 3, 4]]);
  });

  it("keeps the taps when the preferences are saved, and ignores what older code stored", async () => {
    const { getTaps, savePreferences, saveTaps } = await import("@/lib/preferences");
    expect(await getTaps(userId)).toEqual(NO_TAPS);
    await savePreferences(userId, { ...PREFS, excludedAllergens: [] });
    expect((await getTaps(userId)).allergensAnswered).toBe(false);
    const taps: Taps = { swapped: [crypto.randomUUID()], allergensAnswered: true };
    await saveTaps(userId, taps);
    await savePreferences(userId, { ...PREFS, excludedAllergens: [], mealBudget: 700 });
    expect(await getTaps(userId)).toEqual(taps);
    await db()`update preferences set excluded_allergens = '{egg}',
      taps = '{"likes": ["x"], "avoids": ["y"], "fat": "rich", "levels": [3], "kinds": ["fish"], "done": ["fat"]}' where user_id = ${userId}`;
    expect(await getTaps(userId)).toEqual({ ...NO_TAPS, allergensAnswered: true });
  });
});

describe("item details", () => {
  it("shows allergen names, ingredients and cooking steps in the item details", async () => {
    const offers = await import("@/lib/offers");
    const all = await offers.findWeekOffers(PREFS, { maxEffort: "cook" }, MONDAY, EARLY, "en");
    const raw = all.find((o) => o.needsCooking)!;
    const details = await offers.getOfferDetails(raw.id, "en");
    expect(details!.cookingSteps.length).toBeGreaterThan(0);
    expect(details!.allergenNames).toHaveLength(raw.allergens.length);
    expect(details).toMatchObject({ ingredients: expect.any(String), providerAddress: expect.any(String) });
    expect(await offers.getOfferDetails(crypto.randomUUID(), "en")).toBeNull();
  });
});
