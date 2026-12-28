import { existsSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type * as Chat from "@/lib/chat";
import { addDays, jstDate, mondayOf } from "@/lib/dates";
import type { db as Db } from "@/lib/db";
import { NO_TASTE } from "@/lib/planner";
import type * as Proposals from "@/lib/proposals";
import type { Level, Offer, Plan, Preferences, SearchConditions, Taste } from "@/lib/types";
import { resetDatabase } from "../scripts/reset";
import { storedPlans } from "./stored-plans";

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
const CONDITIONS: SearchConditions = {
  freshMethod: "pickup", taste: NO_TASTE,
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
  it("respects the budget and allergens", async () => {
    await chat.ensureWeeklySuggestion(userId, PREFS, NOW);
    const [plan] = await storedPlans(userId);
    expect(plan).toMatchObject({ source: "suggestion", status: "proposed", weekStart: MONDAY, missing: 0 });
    expect(plan!.meals.map((m) => m.date)).toEqual([0, 1, 2, 3, 4].map((d) => addDays(MONDAY, d)));
    expect(plan!.meals.every((m) => m.dishes.every((d) => !d.allergens.includes("shrimp")))).toBe(true);
    expect(plan!.meals.every((m) => m.price <= 900)).toBe(true);
  });

  it("makes one proposal and one message even when called at the same time", async () => {
    await Promise.all(Array.from({ length: 5 }, () => chat.ensureWeeklySuggestion(userId, PREFS, NOW)));
    expect(await db()`select from chat_messages where user_id = ${userId}`).toHaveLength(1);
    const rows = await db()`select id from proposals where user_id = ${userId}`;
    expect(rows).toHaveLength(1);
  });

  it("moves to the next complete week once Monday's deadline has passed", async () => {
    await chat.ensureWeeklySuggestion(userId, PREFS, DEADLINE);
    const [plan] = await storedPlans(userId);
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
      const [plan] = await storedPlans(userId);
      expect(plan).toMatchObject({ weekStart: addDays(MONDAY, 7), missing: 0 });
    } finally {
      await db()`update offers set status = 'open'`;
    }
  });

  it("makes nothing for people who declined or have no matching meals", async () => {
    await chat.ensureWeeklySuggestion(userId, { ...PREFS, suggestionsEnabled: false }, NOW);
    await chat.ensureWeeklySuggestion(userId, { ...PREFS, excludedAllergens: ["soy", "milk"] }, NOW);
    await chat.ensureWeeklySuggestion(userId, { ...PREFS, areaId: "elsewhere" }, NOW);
    expect(await storedPlans(userId)).toEqual([]);
  });

});

describe("building the suggestion", () => {
  it("updates the current suggestion and does not make the weekly one again", async () => {
    await chat.ensureWeeklySuggestion(userId, PREFS, NOW);
    const [before] = await storedPlans(userId);
    const id = await chat.buildSuggestion(userId, PREFS, CONDITIONS, NOW);
    await chat.ensureWeeklySuggestion(userId, PREFS, NOW);
    const plans = await storedPlans(userId);
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({ proposalId: id, groupId: before!.groupId, source: "panel", conditions: CONDITIONS });
    expect((await chat.getCurrentSuggestion(userId, "ja", NOW))!.plan.proposalId).toBe(id);
  });

  it("keeps a saved suggestion and adds a new one", async () => {
    await chat.ensureWeeklySuggestion(userId, PREFS, NOW);
    const [saved] = await storedPlans(userId);
    await proposals.savePlan(userId, saved!.proposalId, true);
    await chat.buildSuggestion(userId, PREFS, CONDITIONS, NOW);
    const [kept, added] = await storedPlans(userId);
    expect(kept).toMatchObject({ proposalId: saved!.proposalId, status: "proposed", saved: true });
    expect(added!.groupId).not.toBe(saved!.groupId);
  });

  it("suggests the lowest price per meal that really adds meals", async () => {
    await chat.buildSuggestion(userId, PREFS, { ...CONDITIONS, budget: 800 }, NOW);
    const { plan, shortage } = (await chat.getCurrentSuggestion(userId, "ja", NOW))!;
    expect(plan.missing).toBeGreaterThan(0);
    expect(shortage!.missing).toBe(plan.missing);
    const { budget, count } = shortage!.raise!;
    for (const [amount, missing] of [[budget, plan.missing - count], [budget - 100, plan.missing]] as const) {
      const other = await newUser();
      await chat.buildSuggestion(other, PREFS, { ...CONDITIONS, budget: amount }, NOW);
      expect((await storedPlans(other))[0]!.missing).toBe(missing);
    }
  });

  it("does not blame the budget when there are too few dishes", async () => {
    const everyMeal = { ...CONDITIONS, lunchDays: PREFS.lunchDays, dinnerDays: PREFS.lunchDays, budget: 2000 };
    await db()`
      insert into offers (menu_id, pickup_start, capacity)
      select id, ${new Date(`${MONDAY}T17:00:00+09:00`)}::timestamptz + make_interval(days => day), 20
      from menus, generate_series(0, 4) as day
      on conflict do nothing`;
    await chat.buildSuggestion(userId, PREFS, everyMeal, NOW);
    // At most 3 shops. Without shrimp, 3 shops with 2 dishes each make 6
    expect((await chat.getCurrentSuggestion(userId, "ja", NOW))!.shortage).toMatchObject({ missing: 4, overBudget: 0, raise: null, noVariety: 4 });
  });
});

describe("a stored plan", () => {
  it("shows only the latest version, at the price when proposed", async () => {
    await chat.ensureWeeklySuggestion(userId, PREFS, NOW);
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
    await chat.ensureWeeklySuggestion(userId, prefs, EARLY);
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
    const id = await chat.buildSuggestion(userId, PREFS, chat.weeklyConditions(PREFS), NOW);
    const [stored] = await storedPlans(userId, "en");
    expect(stored).toMatchObject({ proposalId: id, total: plan!.total });
    expect(stored!.meals.map((m) => m.dishes)).toEqual(plan!.meals.map((m) => m.dishes));
  });

  it("follows changed preferences, but keeps a saved suggestion unless it has an excluded allergen", async () => {
    const prefs = { ...PREFS, mealBudget: 1600 };
    const lastPlan = async () => (await storedPlans(userId)).at(-1)!;
    const follow = (change: Partial<Preferences>) => chat.followPreferences(userId, { ...prefs, ...change }, NO_TASTE, change, EARLY);
    await chat.buildSuggestion(userId, prefs, chat.weeklyConditions(prefs), EARLY);
    const first = await lastPlan();
    await follow({ suggestionsEnabled: false });
    await follow({ excludedAllergens: prefs.excludedAllergens });
    expect((await lastPlan()).proposalId).toBe(first.proposalId);

    await follow({ lunchDays: [0, 2], mealBudget: 1000 });
    const next = await lastPlan();
    expect(next).toMatchObject({ groupId: first.groupId, conditions: { lunchDays: [0, 2], budget: 1000 } });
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
  const HOME: Preferences = { ...PREFS, excludedAllergens: [], maxEffort: "heat", mealBudget: 1600 };
  const build = async (taste: Partial<Taste>, prefs = HOME, user = userId) => {
    await chat.buildSuggestion(user, prefs, chat.weeklyConditions(prefs, { ...NO_TASTE, ...taste }), EARLY);
    return (await chat.getCurrentSuggestion(user, "ja", EARLY))?.plan ?? null;
  };
  const menusOf = (plan: Plan) => plan.meals.flatMap((m) => m.dishes.map((d) => d.menuId));
  const week = async (prefs = HOME, taste?: Taste) => {
    const { findWeekOffers } = await import("@/lib/offers");
    return findWeekOffers(prefs, { maxEffort: prefs.maxEffort, method: "any", freshMethod: "pickup", taste }, MONDAY, EARLY, "ja");
  };
  /** A bento outside the plan */
  const other = async (plan: Plan, test: (o: Offer) => boolean = () => true) =>
    (await week()).find((o) => o.level === 4 && o.mealTime === "lunch" && !menusOf(plan).includes(o.menuId) && test(o))!;

  it("keeps a liked dish and leaves out an avoided one, unless its allergen or price does not fit", async () => {
    const plan = (await build({}))!;
    const wanted = await other(plan, (o) => o.allergens.length > 0);
    const avoided = plan.meals[0]!.dishes[0]!.menuId;
    const taste = { likes: [wanted.menuId], avoids: [avoided] };
    const next = (await build(taste))!;
    expect(next).toMatchObject({ groupId: plan.groupId, missing: 0 });
    expect(menusOf(next)).toContain(wanted.menuId);
    expect(menusOf(next)).not.toContain(avoided);
    const strict = (await build(taste, { ...HOME, excludedAllergens: wanted.allergens.slice(0, 1) }))!;
    expect(strict.meals.flatMap((m) => m.dishes).some((d) => d.allergens.includes(wanted.allergens[0]!))).toBe(false);
    const cheap = await build(taste, { ...HOME, mealBudget: wanted.price - 1 });
    expect(menusOf(cheap!)).not.toContain(wanted.menuId);
    expect(cheap!.meals.every((m) => m.price < wanted.price)).toBe(true);
  });

  it("changes nothing when the dishes stay the same, so moved days stay too", async () => {
    const plan = (await build({}))!;
    const { mealTime } = plan.meals[0]!;
    await proposals.moveMeal(userId, HOME, plan.proposalId, plan.meals[0]!, { date: plan.meals[1]!.date, mealTime }, EARLY);
    const moved = (await chat.getCurrentSuggestion(userId, "ja", EARLY))!.plan;
    expect(moved.proposalId).not.toBe(plan.proposalId);
    const same = (await build({ avoids: [crypto.randomUUID()] }))!;
    expect(same.proposalId).toBe(moved.proposalId);
    expect(same.conditions.taste!.avoids).toHaveLength(1);
    expect(same.meals).toEqual(moved.meals);
  });

  it("puts a chosen type above the effort limit, with only the work that type needs", async () => {
    const ready = { ...HOME, maxEffort: "none" } as const;
    const levels = async (chosen: Level[]) =>
      [...new Set((await week(ready, { ...NO_TASTE, levels: chosen })).map((o) => o.level))].sort();
    expect([await levels([]), await levels([3]), await levels([1])]).toEqual([[4], [2, 3, 4], [1, 2, 3, 4]]);
    const plan = (await build({ levels: [2] }, ready))!;
    expect(plan.meals.length).toBeGreaterThan(0);
    expect(plan.meals.every((m) => m.dishes[0]!.level === 2 && m.dishes.some((d) => d.role === "side"))).toBe(true);
  });

  it("no longer shows a suggestion when nothing fits, and makes a new one once something does", async () => {
    const plan = (await build({}))!;
    expect(await build({}, { ...HOME, excludedAllergens: ["soy", "milk"] })).toBeNull();
    const next = (await build({}))!;
    expect(next.groupId).not.toBe(plan.groupId);
  });

  it("puts an item in the suggestion, or says why not and leaves it alone", async () => {
    const plan = (await build({}))!;
    const item = await other(plan, (o) => o.allergens.length > 0);
    const add = (of: Offer, prefs = HOME, now = EARLY) =>
      chat.addToCart(userId, prefs, { ...NO_TASTE, likes: [of.menuId] }, of, now);
    expect(await add(item, { ...HOME, excludedAllergens: item.allergens })).toBe("excluded");
    expect(await add(plan.meals[0]!.dishes[0]!)).toBe("already");
    const cooked = (await week({ ...HOME, maxEffort: "cook" })).find((o) => o.needsCooking)!;
    expect(await add(cooked)).toBe("conditions");
    expect((await storedPlans(userId))[0]!.proposalId).toBe(plan.proposalId);

    expect(await add(item)).toBeNull();
    const [placed] = await storedPlans(userId);
    expect(placed!.groupId).toBe(plan.groupId);
    expect(menusOf(placed!)).toContain(item.menuId);
    // The next tap keeps it
    expect(menusOf((await build({ likes: [item.menuId], fat: "light" }))!)).toContain(item.menuId);

    userId = await newUser();
    expect(await add(item)).toBeNull();
    expect(menusOf((await storedPlans(userId))[0]!)).toContain(item.menuId);
  });

  it("shows different kinds on the first card, which taps do not change", async () => {
    const { dishes, fat } = await chat.getCardDishes(HOME, MONDAY, "ja", EARLY);
    expect(new Set(dishes.slice(0, 3).map((d) => d.kind)).size).toBe(3);
    expect(new Set(dishes.map((d) => d.menuId)).size).toBe(dishes.length);
    expect(fat!.light.fat).toBeLessThan(fat!.rich.fat);
    const safe = await chat.getCardDishes({ ...HOME, excludedAllergens: ["egg"] }, MONDAY, "ja", EARLY);
    expect(safe.dishes.some((d) => d.allergens.includes("egg"))).toBe(false);
  });

  it("tells nothing to leave out from never asked, and keeps the taps when the preferences are saved", async () => {
    const { getTaps, NO_TAPS, savePreferences, saveTaps } = await import("@/lib/preferences");
    expect(await getTaps(userId)).toEqual(NO_TAPS);
    await savePreferences(userId, HOME);
    expect((await getTaps(userId)).allergensAnswered).toBe(false);
    const taps = { ...NO_TAPS, allergensAnswered: true, fat: "light", done: ["dishes"] } as const;
    await saveTaps(userId, { ...taps, done: [...taps.done] });
    await savePreferences(userId, { ...HOME, mealBudget: 700 });
    expect(await getTaps(userId)).toEqual(taps);
    // Older code stores only the allergens
    await db()`update preferences set taps = '{}', excluded_allergens = '{egg}' where user_id = ${userId}`;
    expect((await getTaps(userId)).allergensAnswered).toBe(true);
  });
});

describe("adding an item to a plan", () => {
  it("shows only the days that fit, and the item can be added there", async () => {
    const prefs = { ...PREFS, mealBudget: 1600 };
    await chat.buildSuggestion(userId, prefs, { ...CONDITIONS, budget: 1600, maxEffort: "heat", kind: "any" }, EARLY);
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
      await chat.buildSuggestion(user, prefs, { ...CONDITIONS, budget: 1600, maxEffort: "heat", kind: "any" }, EARLY);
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
