import { existsSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type * as Auth from "@/lib/auth";
import { reviewPlan } from "@/lib/checkout";
import { addDays, jstDate, mondayOf } from "@/lib/dates";
import type { db as Db } from "@/lib/db";
import type * as Drafts from "@/lib/order-draft";
import type * as Proposals from "@/lib/proposals";
import type * as Saved from "@/lib/saved";
import type { DateString, Preferences } from "@/lib/types";
import type * as Viewer from "@/lib/viewer";
import { resetDatabase } from "../scripts/reset";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
    delete: (name: string) => jar.delete(name),
  }),
}));

const MONDAY = addDays(mondayOf(jstDate(new Date())), 7);
const EARLY = new Date(`${addDays(MONDAY, -5)}T09:00:00+09:00`);
const PREFS: Preferences = {
  areaId: "sample", days: [0, 1, 2], mealBudget: 1200, maxEffort: "heat", priorities: [],
  excludedAllergens: [], nutritionGoal: "balance", receive: ["delivery"], suggestionsEnabled: true,
};
const on = (day: number): DateString => addDays(MONDAY, day);

describe("order draft", () => {
  let db: typeof Db;
  let draft: typeof Drafts;
  let proposals: typeof Proposals;
  let saved: typeof Saved;
  let auth: typeof Auth;
  let viewer: typeof Viewer;
  let userId: string;
  /** Menu IDs of the sample data by level and role */
  let fresh: string[];
  let main: string;
  let side: string;

  const get = () => draft.getDraft(userId, PREFS, "ja", EARLY);
  const like = (...menuIds: string[]) => Promise.all(menuIds.map((id) => saved.setLike(userId, id, true)));
  const likes = async () => (await saved.getLikes(userId)).sort();
  const place = (menuId: string, to: DateString) => draft.placeDish(userId, PREFS, menuId, to, EARLY);
  const days = async () => (await get()).meals.map((m) => [m.date, ...m.dishes.map((d) => d.menuId)]);
  const offerOn = async (menuId: string, date: DateString) => (await db()<{ id: string }[]>`
    select id from offer_details where menu_id = ${menuId} and method = 'delivery'
      and pickup_date = ${date}::date order by pickup_start limit 1`)[0]!.id;
  const newUser = async () => (await db()<{ id: string }[]>`insert into profiles default values returning id`)[0]!.id;

  beforeAll(async () => {
    if (existsSync(".env.local")) process.loadEnvFile(".env.local");
    const url = process.env.TEST_DATABASE_URL;
    if (!url) throw new Error("TEST_DATABASE_URL is not set");
    await resetDatabase(url);
    Object.assign(process.env, { DATABASE_URL: url, AUTH_SECRET: "test", AUTH_MODE: "dev" });
    delete process.env.VERCEL;
    ({ db } = await import("@/lib/db"));
    draft = await import("@/lib/order-draft");
    proposals = await import("@/lib/proposals");
    saved = await import("@/lib/saved");
    auth = await import("@/lib/auth");
    viewer = await import("@/lib/viewer");
    const menus = async (level: number, role: string) => (await db()<{ id: string }[]>`
      select m.id from menus m join shipping_fees f on f.provider_id = m.provider_id
      where level = ${level} and role = ${role} order by m.id`).map((m) => m.id);
    fresh = await menus(4, "set");
    [main, side] = [(await menus(2, "main"))[0]!, (await menus(2, "side"))[0]!];
  });
  beforeEach(async () => {
    userId = await newUser();
  });
  afterAll(async () => {
    await db?.().end();
  });

  it("puts a liked dish on a day, moves it, and takes it off, while the like stays", async () => {
    await like(fresh[0]!, fresh[1]!);
    expect(await get()).toMatchObject({ proposalId: null, weekStart: MONDAY, meals: [], dates: [on(0), on(1), on(2)] });
    expect(await place(fresh[0]!, on(0))).toBeNull();
    // A day outside the preferences is fine too, and is shown while it has a dish
    expect(await draft.moveDay(userId, PREFS, on(0), on(5), EARLY)).toBeNull();
    const moved = await get();
    expect(moved.meals).toMatchObject([{ date: on(5), dishes: [{ menuId: fresh[0], pickupDate: on(5) }] }]);
    expect(moved.dates).toContainEqual(on(5));
    expect(await draft.takeOff(userId, on(5), undefined, EARLY)).toBeNull();
    expect(await get()).toMatchObject({ proposalId: null, meals: [] });
    expect(await draft.takeOff(userId, on(5), undefined, EARLY)).toBe("stale");
    expect(await likes()).toEqual([fresh[0], fresh[1]].sort());
  });

  it("puts one dish on three days, and changing one leaves the others", async () => {
    await like(fresh[0]!, fresh[1]!);
    for (const day of [0, 1, 2]) await place(fresh[0]!, on(day));
    const { subtotal, meals } = await get();
    expect(await days()).toEqual([0, 1, 2].map((day) => [on(day), fresh[0]]));
    expect(subtotal).toBe(3 * meals[0]!.dishes[0]!.price);
    await place(fresh[1]!, on(1));
    await draft.takeOff(userId, on(1), fresh[0]!, EARLY);
    await draft.takeOff(userId, on(0), undefined, EARLY);
    expect(await days()).toEqual([[on(1), fresh[1]], [on(2), fresh[0]]]);
    const plan = (await proposals.getCurrentPlan(userId, (await get()).proposalId!, "ja"))!;
    expect(plan.meals).toHaveLength(2);
  });

  it("keeps the week when a like is taken back, and places the dish again only while it is there", async () => {
    await like(fresh[0]!);
    await place(fresh[0]!, on(0));
    await saved.setLike(userId, fresh[0]!, false);
    expect(await get()).toMatchObject({ liked: [], meals: [{ dishes: [{ menuId: fresh[0] }] }] });
    expect(await place(fresh[0]!, on(0))).toBeNull();
    expect(await draft.moveDay(userId, PREFS, on(0), on(1), EARLY)).toBeNull();
    await draft.takeOff(userId, on(1), undefined, EARLY);
    expect(await place(fresh[0]!, on(0))).toBe("stale");
  });

  it("adds any number of dishes to a day, also the same one twice, and takes off one at a time", async () => {
    await like(fresh[0]!, main, side);
    for (const id of [fresh[0]!, side, main, side, main]) expect(await place(id, on(1))).toBeNull();
    expect(await days()).toEqual([[on(1), fresh[0], main, main, side, side]]);
    const { subtotal, meals, proposalId } = await get();
    expect(subtotal).toBe(meals[0]!.dishes.reduce((sum, dish) => sum + dish.price, 0));
    // The review lists every serving, and their number is checked against the stock
    const plan = (await proposals.getCurrentPlan(userId, proposalId!, "ja"))!;
    const checks = { excludedAllergens: [], receive: [], outOfArea: new Set<string>(), rights: [], now: EARLY };
    expect(reviewPlan(plan, checks)).toMatchObject({ blocked: false, subtotal });
    plan.meals[0]!.dishes.filter((dish) => dish.menuId === main).forEach((dish) => { dish.remaining = 1; });
    const lines = reviewPlan(plan, checks).groups.flatMap((group) => group.lines);
    expect(lines).toHaveLength(5);
    expect(lines.filter((line) => line.problem === "soldOut").map((line) => line.dish.menuId)).toEqual([main, main]);

    await draft.takeOff(userId, on(1), main, EARLY);
    expect(await days()).toEqual([[on(1), fresh[0], main, side, side]]);
    expect(await draft.takeOff(userId, on(1), fresh[1]!, EARLY)).toBe("stale");
    await place(fresh[0]!, on(0));
    expect(await draft.moveDay(userId, PREFS, on(1), on(0), EARLY)).toBeNull();
    expect(await days()).toEqual([[on(0), fresh[0], main, side, side], [on(1), fresh[0]]]);
    // One tap at a time
    await draft.undo(userId, PREFS, EARLY);
    await draft.undo(userId, PREFS, EARLY);
    await draft.undo(userId, PREFS, EARLY);
    expect(await days()).toEqual([[on(1), fresh[0], main, main, side, side]]);
  });

  it("keeps the other dishes of a day when a shop stops one", async () => {
    await like(fresh[0]!, fresh[1]!);
    for (const id of [fresh[0]!, fresh[1]!, fresh[1]!]) await place(id, on(0));
    await db()`update offers set status = 'stopped' where menu_id = ${fresh[1]!}`;
    try {
      const { proposalId, gone } = await get();
      expect([await days(), gone]).toEqual([[[on(0), fresh[0]]], 2]);
      const plan = (await proposals.getCurrentPlan(userId, proposalId!, "ja"))!;
      expect([plan.meals[0]!.dishes.length, plan.gone]).toEqual([1, 2]);
    } finally {
      await db()`update offers set status = 'open'`;
    }
  });

  it("reads an older lunch and dinner as one day, which moves and comes back as a whole", async () => {
    await like(fresh[0]!, fresh[1]!);
    for (const id of [fresh[0]!, fresh[1]!, fresh[0]!]) await place(id, on(1));
    const { subtotal, proposalId } = await get();
    // The same dish at the same place for lunch and dinner
    await db()`update proposal_lines set meal_time = 'dinner', position = position - 2 where proposal_id = ${proposalId} and position = 2`;
    const whole = [fresh[0], fresh[1], fresh[0]];
    expect([await days(), (await get()).subtotal]).toEqual([[[on(1), ...whole]], subtotal]);
    const plan = (await proposals.getCurrentPlan(userId, proposalId!, "ja"))!;
    expect([plan.meals.length, plan.total, plan.gone]).toEqual([1, subtotal + plan.shipping, 0]);
    await place(fresh[1]!, on(2));
    expect(await draft.moveDay(userId, PREFS, on(1), on(2), EARLY)).toBeNull();
    expect(await days()).toEqual([[on(1), fresh[1]], [on(2), ...whole]]);
    for (let i = 0; i < 2; i++) await draft.undo(userId, PREFS, EARLY);
    expect([await days(), (await get()).subtotal]).toEqual([[[on(1), ...whole]], subtotal]);
  });

  it("takes the earliest offer of a fresh dish that can still be ordered, whatever its time", async () => {
    await like(fresh[0]!);
    const hour = async () => (await get()).meals.map((meal) => meal.dishes[0]!.pickupStart.getUTCHours() + 9);
    await place(fresh[0]!, on(0));
    expect(await hour()).toEqual([11]);
    await db()`update offers set status = 'stopped' where menu_id = ${fresh[0]!} and extract(hour from pickup_start at time zone 'Asia/Tokyo') = 11`;
    try {
      await place(fresh[0]!, on(1));
      expect(await hour()).toEqual([17]);
      const { proposalId } = await get();
      const plan = (await proposals.getCurrentPlan(userId, proposalId!, "ja"))!;
      expect(reviewPlan(plan, { ...PREFS, outOfArea: new Set(), rights: [], now: EARLY }).blocked).toBe(false);
    } finally {
      await db()`update offers set status = 'open'`;
    }
  });

  it("reads older lunch and dinner days as days, and saves them as one list", async () => {
    const { getPreferences, savePreferences } = await import("@/lib/preferences");
    await savePreferences(userId, PREFS);
    await db()`update preferences set lunch_days = '{1}', dinner_days = '{0,1}', weekly_budget = 2700, meal_budget = 900 where user_id = ${userId}`;
    const read = (await getPreferences(userId))!;
    expect(read).toMatchObject({ days: [0, 1], mealBudget: 900 });
    await savePreferences(userId, read);
    expect((await db()`select lunch_days, dinner_days from preferences where user_id = ${userId}`)[0]).toEqual({ lunchDays: [0, 1], dinnerDays: [] });
    expect(await getPreferences(userId)).toEqual(read);
  });

  it("counts a day with several mains as one meal for Plan", async () => {
    const { planWeek, getInOrders } = await import("@/lib/chat");
    const { NO_TAPS } = await import("@/lib/preferences");
    await like(fresh[0]!, fresh[1]!);
    for (const id of [fresh[0]!, fresh[1]!, fresh[0]!]) await place(id, on(0));
    const picked = await getInOrders(userId, PREFS, "ja", EARLY);
    expect((await planWeek(PREFS, NO_TAPS, picked, "ja", EARLY)).wanted).toBe(2);
  });

  it("swaps two days, with the offers of the new days", async () => {
    await like(fresh[0]!, fresh[1]!);
    await place(fresh[0]!, on(0));
    await place(fresh[1]!, on(2));
    expect(await draft.moveDay(userId, PREFS, on(0), on(2), EARLY)).toBeNull();
    const { meals } = await get();
    expect(meals.map((m) => [m.date, m.dishes[0]!.menuId, m.dishes[0]!.pickupDate])).toEqual([
      [on(0), fresh[1], on(0)], [on(2), fresh[0], on(2)],
    ]);
  });

  it("accepts a day the dish is not made for, and leaves it to the review", async () => {
    await like(fresh[0]!);
    await db()`update offers set status = 'stopped' where menu_id = ${fresh[0]!}
      and (pickup_start at time zone 'Asia/Tokyo')::date = ${on(1)}::date`;
    try {
      expect(await place(fresh[0]!, on(1))).toBeNull();
      const { proposalId } = await get();
      const plan = (await proposals.getCurrentPlan(userId, proposalId!, "ja"))!;
      const review = reviewPlan(plan, { excludedAllergens: [], receive: [], outOfArea: new Set(), rights: [], now: EARLY });
      expect(review.groups[0]!.lines[0]).toMatchObject({ date: on(1), problem: "day" });
      const [other] = await proposals.findReplacements(PREFS, plan, [on(1)], "ja", EARLY);
      expect(await proposals.replaceMeal(userId, PREFS, proposalId!, on(1), other!.dishes.map((d) => d.id), EARLY)).toBeNull();
      expect((await get()).meals[0]!.dishes[0]!.menuId).toBe(other!.dishes[0]!.menuId);
    } finally {
      await db()`update offers set status = 'open'`;
    }
  });

  it("fills the empty days with liked dishes that are not in the week, each once", async () => {
    await like(fresh[0]!, fresh[1]!, side);
    await place(fresh[0]!, on(1));
    expect(await draft.fillWeek(userId, PREFS, EARLY)).toBeNull();
    expect(await days()).toEqual([[on(0), fresh[1]], [on(1), fresh[0]]]);
    expect(await draft.fillWeek(userId, PREFS, EARLY)).toBe("noDay");
    // Never more than the wanted days
    await like(...fresh);
    expect(await draft.fillWeek(userId, PREFS, EARLY)).toBeNull();
    const menus = (await days()).map(([, menuId]) => menuId);
    expect([menus.length, new Set(menus).size]).toEqual([3, 3]);
  });

  it("adds a week from Plan without moving or repeating what is there", async () => {
    await like(fresh[0]!, fresh[1]!);
    await place(fresh[0]!, on(0));
    const meal = async (menuId: string, date: DateString) => ({ date, offerIds: [await offerOn(menuId, date)] });
    expect(await draft.addPlaced(userId, PREFS, [
      await meal(fresh[0]!, on(1)), await meal(fresh[1]!, on(1)), await meal(fresh[2]!, on(0)),
    ], EARLY)).toBeNull();
    // The third wanted a day that is taken
    expect(await days()).toEqual([[on(0), fresh[0]], [on(1), fresh[1]], [on(2), fresh[2]]]);
    expect(await draft.addPlaced(userId, PREFS, [{ date: on(0), offerIds: [crypto.randomUUID()] }], EARLY)).toBe("unavailable");
  });

  it("moves the order to another week, by hand or once its week has begun", async () => {
    await like(fresh[0]!);
    await place(fresh[0]!, on(2));
    expect(await draft.setWeek(userId, PREFS, addDays(MONDAY, 7), EARLY)).toBeNull();
    expect((await get()).meals).toMatchObject([{ date: on(9), dishes: [{ pickupDate: on(9) }] }]);
    const later = new Date(`${addDays(MONDAY, 8)}T09:00:00+09:00`);
    const next = await draft.getDraft(userId, PREFS, "ja", later);
    expect(next.meals).toMatchObject([{ date: on(16), dishes: [{ pickupDate: on(16) }] }]);
  });

  it("tells that a shop stopped a dish, and reports price changes until they are accepted", async () => {
    await like(fresh[0]!, fresh[1]!);
    await place(fresh[0]!, on(0));
    await place(fresh[1]!, on(1));
    await db()`update menus set price = price + 50 where id = ${fresh[1]!}`;
    await db()`update offers set status = 'stopped' where menu_id = ${fresh[0]!}`;
    const repriced = async () => (await proposals.getCurrentPlan(userId, (await get()).proposalId!, "ja"))!.repriced;
    try {
      expect(await days()).toEqual([[on(1), fresh[1]]]);
      const { gone, liked } = await get();
      expect([gone, liked.find((item) => item.menuId === fresh[0])!.offer]).toEqual([1, null]);
      await draft.moveDay(userId, PREFS, on(1), on(2), EARLY);
      expect(await repriced()).toBe(true);
      await draft.repriceDraft(userId, EARLY);
      expect(await repriced()).toBe(false);
    } finally {
      await db()`update menus set price = price - 50 where id = ${fresh[1]!}`;
      await db()`update offers set status = 'open'`;
    }
  });

  it("loses nothing when two changes happen at once", async () => {
    await like(fresh[0]!, fresh[1]!);
    expect(await Promise.all([place(fresh[0]!, on(0)), place(fresh[1]!, on(1))])).toEqual([null, null]);
    expect(await days()).toEqual([[on(0), fresh[0]], [on(1), fresh[1]]]);
  });

  it("shares the stock of one delivery among the days in the review", async () => {
    await like(main);
    await place(main, on(0));
    await place(main, on(1));
    const plan = (await proposals.getCurrentPlan(userId, (await get()).proposalId!, "ja"))!;
    const checks = { excludedAllergens: [], receive: [], outOfArea: new Set<string>(), rights: [], now: EARLY };
    expect(reviewPlan(plan, checks)).toMatchObject({ blocked: false, subtotal: plan.meals.reduce((sum, m) => sum + m.price, 0) });
    plan.meals.forEach((meal) => { meal.dishes[0]!.remaining = 1; });
    const lines = reviewPlan(plan, checks).groups.flatMap((group) => group.lines);
    expect(lines.map((line) => line.problem)).toEqual(["soldOut", "soldOut"]);
  });

  describe("the receiving condition", () => {
    const either = { ...PREFS, receive: [] };
    const pickup: Preferences = { ...PREFS, receive: ["pickup"] };
    const methods = async (prefs: Preferences) =>
      (await draft.getDraft(userId, prefs, "ja", EARLY)).meals.flatMap((meal) => meal.dishes.map((dish) => dish.method));
    const problems = async (prefs: Preferences) => {
      const { proposalId } = await draft.getDraft(userId, prefs, "ja", EARLY);
      const plan = (await proposals.getCurrentPlan(userId, proposalId!, "ja"))!;
      const review = reviewPlan(plan, { ...prefs, outOfArea: new Set(), rights: [], now: EARLY });
      return { blocked: review.blocked, of: review.groups.flatMap((group) => group.lines.map((line) => line.problem)) };
    };

    it("is saved for guests and members, apart from the taps in Plan", async () => {
      const { getPreferences, getTaps, savePreferences, saveTaps, NO_TAPS } = await import("@/lib/preferences");
      const { id: memberId } = (await db()<{ id: string }[]>`
        insert into profiles (email) values (${`${crypto.randomUUID()}@example.com`}) returning id`)[0]!;
      for (const id of [userId, memberId]) {
        await savePreferences(id, PREFS);
        await saveTaps(id, { ...NO_TAPS, swapped: [id] });
        await savePreferences(id, pickup);
        expect([(await getPreferences(id))!.receive, (await getTaps(id)).swapped]).toEqual([["pickup"], [id]]);
      }
      // Rows from before have none, which means both
      await db()`update preferences set taps = '{}' where user_id = ${userId}`;
      expect((await getPreferences(userId))!.receive).toEqual([]);
    });

    it("limits what is found, what Plan suggests and what is placed", async () => {
      const { findWeekOffers } = await import("@/lib/offers");
      const { planWeek, NOTHING_PICKED } = await import("@/lib/chat");
      const { NO_TAPS } = await import("@/lib/preferences");
      for (const way of ["pickup", "delivery"] as const) {
        const prefs = { ...PREFS, receive: [way] };
        const found = await findWeekOffers(prefs, { maxEffort: "cook" }, MONDAY, EARLY, "ja");
        const { meals } = await planWeek(prefs, NO_TAPS, NOTHING_PICKED, "ja", EARLY);
        for (const dishes of [found, meals.flatMap((meal) => meal.dishes)]) {
          expect([...new Set(dishes.map((dish) => dish.method))]).toEqual([way]);
        }
      }
      await like(main, fresh[0]!);
      const liked = await saved.getLikedItems(userId, pickup, "ja", EARLY);
      expect(Object.fromEntries(liked.map((item) => [item.menuId, item.misfit]))).toEqual({ [main]: "receive", [fresh[0]!]: null });
      expect(await draft.placeDish(userId, pickup, main, on(1), EARLY)).toBe("unavailable");
      expect(await draft.fillWeek(userId, pickup, EARLY)).toBeNull();
      expect(await methods(pickup)).toEqual(["pickup"]);
    });

    it("keeps a placed dish that stops fitting, but the review does not let it be ordered", async () => {
      await like(main);
      await place(main, on(1));
      expect(await problems(PREFS)).toEqual({ blocked: false, of: [null] });
      expect(await problems(pickup)).toEqual({ blocked: true, of: ["receive"] });
      expect(await problems(either)).toEqual({ blocked: false, of: [null] });
      const { allergens } = (await get()).meals[0]!.dishes[0]!;
      if (allergens.length > 0) expect(await problems({ ...either, excludedAllergens: allergens })).toEqual({ blocked: true, of: ["excluded"] });
    });

    it("receives a placed dish the other way when it can be", async () => {
      await like(fresh[0]!);
      await place(fresh[0]!, on(1));
      expect(await methods(PREFS)).toEqual(["delivery"]);
      expect(await methods(pickup)).toEqual(["pickup"]);
      expect(await problems(pickup)).toEqual({ blocked: false, of: [null] });
      // It is not a change of the person, so undo still takes back the placing
      expect(await draft.undo(userId, pickup, EARLY)).toBeNull();
      expect(await methods(pickup)).toEqual([]);
    });
  });

  describe("undo", () => {
    const undo = () => draft.undo(userId, PREFS, EARLY);

    it("takes back every kind of change, one after the other, and leaves the likes alone", async () => {
      await like(fresh[0]!, fresh[1]!, fresh[2]!);
      const states = [await days()];
      const planned = (await offerOn(fresh[3]!, on(2)));
      for (const change of [
        () => place(fresh[0]!, on(0)),
        () => place(fresh[0]!, on(0)),
        () => draft.moveDay(userId, PREFS, on(0), on(1), EARLY),
        () => draft.fillWeek(userId, PREFS, EARLY),
        () => draft.takeOff(userId, on(1), undefined, EARLY),
        () => draft.takeOff(userId, on(0), undefined, EARLY),
        () => draft.takeOff(userId, on(2), undefined, EARLY),
        () => draft.addPlaced(userId, PREFS, [{ date: on(2), offerIds: [planned] }], EARLY),
        () => draft.setWeek(userId, PREFS, addDays(MONDAY, 7), EARLY),
      ]) {
        expect(await change()).toBeNull();
        states.push(await days());
      }
      const before = await likes();
      for (const state of states.reverse().slice(1)) {
        expect((await get()).canUndo).toBe(true);
        expect(await undo()).toBeNull();
        expect(await days()).toEqual(state);
      }
      expect((await get()).canUndo).toBe(false);
      expect(await undo()).toBe("stale");
      expect(await likes()).toEqual(before);
      // Goes on from there
      await draft.fillWeek(userId, PREFS, EARLY);
      expect(await days()).toHaveLength(3);
      await undo();
      expect(await days()).toEqual([]);
    });

    it("brings back neither a dish the shop stopped nor a week that is over", async () => {
      await like(fresh[0]!, fresh[1]!);
      await place(fresh[0]!, on(0));
      await place(fresh[1]!, on(1));
      await draft.takeOff(userId, on(0), undefined, EARLY);
      await db()`update menus set status = 'stopped' where id = ${fresh[0]!}`;
      try {
        await undo();
        expect(await days()).toEqual([[on(1), fresh[1]]]);
      } finally {
        await db()`update menus set status = 'published' where id = ${fresh[0]!}`;
      }
      const later = new Date(EARLY.getTime() + 7 * 24 * 60 * 60 * 1000);
      expect((await draft.getDraft(userId, PREFS, "ja", later)).weekStart > MONDAY).toBe(true);
      expect(await draft.undo(userId, PREFS, later)).toBeNull();
      expect((await draft.getDraft(userId, PREFS, "ja", later)).weekStart > MONDAY).toBe(true);
    });

    it("never reaches the order of someone else", async () => {
      await like(fresh[0]!);
      await place(fresh[0]!, on(0));
      const { proposalId } = await get();
      const other = await newUser();
      expect(await draft.undo(other, PREFS, EARLY)).toBe("stale");
      await saved.setLike(other, fresh[1]!, true);
      await draft.placeDish(other, PREFS, fresh[1]!, on(0), EARLY);
      await db()`update proposals set conditions = conditions || ${db().json({ previous: proposalId })} where user_id = ${other}`;
      await draft.undo(other, PREFS, EARLY);
      expect((await draft.getDraft(other, PREFS, "ja", EARLY)).meals).toEqual([]);
      expect(await days()).toEqual([[on(0), fresh[0]]]);
    });
  });

  it("is neither the suggestion nor a saved plan, and other people cannot change it", async () => {
    await like(fresh[0]!);
    await place(fresh[0]!, on(0));
    const other = await newUser();
    expect(await saved.getLikes(other)).toEqual([]);
    await saved.setLike(other, fresh[0]!, false);
    expect(await likes()).toEqual([fresh[0]]);
    expect(await db()`select 1 from chat_messages where user_id = ${userId}`).toHaveLength(0);
    expect(await proposals.getSavedPlans(userId, "ja")).toEqual([]);
    expect(await draft.placeDish(other, PREFS, fresh[0]!, on(1), EARLY)).toBe("stale");
  });

  it("fills the week for a guest who only liked dishes and has no preferences", async () => {
    await db()`insert into settings (key, value) values ('mode:guests', '{"registration": "first-order", "planning": "standard"}'), ('mode', '"guests"')`;
    try {
      const guest = await auth.startGuest();
      await Promise.all(fresh.slice(0, 3).map((id) => saved.setLike(guest.id, id, true)));
      const { userId: id, prefs, answered } = (await viewer.loadViewer(guest))!;
      expect([id, answered]).toEqual([guest.id, false]);
      expect((await draft.getDraft(id!, prefs, "ja")).liked).toHaveLength(3);
      expect(await draft.fillWeek(id!, prefs)).toBeNull();
      expect(await draft.getDraft(id!, prefs, "ja")).toMatchObject({ liked: [{}, {}, {}], meals: [{}, {}, {}] });
    } finally {
      await db()`insert into settings (key, value) values ('mode', '"standard"')`;
    }
  });

  it("keeps the guest's week and the likes and dishes of both after login", async () => {
    const memberId = (await db()<{ id: string }[]>`
      insert into profiles (email) values (${`${crypto.randomUUID()}@example.com`}) returning id`)[0]!.id;
    const guestId = userId;
    await like(fresh[0]!, fresh[1]!);
    await place(fresh[0]!, on(0));
    const { proposalId } = await get();
    userId = memberId;
    await like(fresh[2]!);
    await place(fresh[2]!, on(0));
    await saved.setLike(memberId, fresh[2]!, false);
    await proposals.movePlan(guestId, memberId, proposalId!);
    expect(await days()).toEqual([[on(0), fresh[0]]]);
    expect(await likes()).toEqual([fresh[0], fresh[1], fresh[2]].sort());
  });
});
