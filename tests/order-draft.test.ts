import { existsSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type * as Auth from "@/lib/auth";
import { reviewPlan } from "@/lib/checkout";
import { addDays, jstDate, mondayOf } from "@/lib/dates";
import type { db as Db } from "@/lib/db";
import type * as Drafts from "@/lib/order-draft";
import type * as Proposals from "@/lib/proposals";
import type { MealSlot, Preferences } from "@/lib/types";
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
  areaId: "sample", lunchDays: [0, 1, 2], dinnerDays: [], mealBudget: 1200, maxEffort: "heat", priorities: [],
  excludedAllergens: [], nutritionGoal: "balance", freshMethod: "delivery", suggestionsEnabled: true,
};
const lunch = (day: number): MealSlot => ({ date: addDays(MONDAY, day), mealTime: "lunch" });

describe("order draft", () => {
  let db: typeof Db;
  let draft: typeof Drafts;
  let proposals: typeof Proposals;
  let auth: typeof Auth;
  let viewer: typeof Viewer;
  let userId: string;
  /** Menu IDs of the sample data by level and role */
  let fresh: string[];
  let main: string;
  let side: string;

  const get = () => draft.getDraft(userId, PREFS, "ja", EARLY);
  const pick = (...menuIds: string[]) => Promise.all(menuIds.map((id) => draft.pick(userId, id)));
  const place = (menuId: string, to: MealSlot) => draft.placeDish(userId, PREFS, menuId, to, EARLY);
  const days = async () => (await get()).meals.map((m) => [m.date, ...m.dishes.map((d) => d.menuId)]);
  const waiting = async () => (await get()).undecided.map((item) => item.menuId).sort();
  const offerOn = async (menuId: string, { date, mealTime }: MealSlot) => (await db()<{ id: string }[]>`
    select id from offer_details where menu_id = ${menuId} and method = 'delivery'
      and pickup_date = ${date}::date and meal_time = ${mealTime}`)[0]!.id;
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

  it("gives a waiting dish a day, moves it, and takes the day back", async () => {
    await pick(fresh[0]!, fresh[1]!);
    expect(await get()).toMatchObject({ proposalId: null, weekStart: MONDAY, meals: [], slots: [lunch(0), lunch(1), lunch(2)] });
    expect(await place(fresh[0]!, lunch(0))).toBeNull();
    expect(await waiting()).toEqual([fresh[1]]);
    // A day outside the preferences is fine too, and is shown while it has a dish
    expect(await draft.moveDay(userId, PREFS, lunch(0), lunch(5), EARLY)).toBeNull();
    const moved = await get();
    expect(moved.meals).toMatchObject([{ ...lunch(5), dishes: [{ menuId: fresh[0], pickupDate: lunch(5).date }] }]);
    expect(moved.slots).toContainEqual(lunch(5));
    expect((await draft.getPickedMenus(userId)).map((m) => m.menuId).sort()).toEqual([fresh[0], fresh[1]].sort());
    expect(await draft.unplace(userId, fresh[0]!, lunch(5), EARLY)).toBeNull();
    expect(await get()).toMatchObject({ proposalId: null, meals: [] });
    expect(await waiting()).toEqual([fresh[0], fresh[1]].sort());
  });

  it("returns the dish it replaces to the waiting ones, and lets sides join a main", async () => {
    await pick(fresh[0]!, main, side);
    await place(fresh[0]!, lunch(1));
    await place(side, lunch(1));
    await place(main, lunch(1));
    expect(await days()).toEqual([[lunch(1).date, main, side]]);
    expect(await waiting()).toEqual([fresh[0]]);
  });

  it("swaps two days, with the offers of the new days", async () => {
    await pick(fresh[0]!, fresh[1]!);
    await place(fresh[0]!, lunch(0));
    await place(fresh[1]!, lunch(2));
    expect(await draft.moveDay(userId, PREFS, lunch(0), lunch(2), EARLY)).toBeNull();
    const { meals } = await get();
    expect(meals.map((m) => [m.date, m.dishes[0]!.menuId, m.dishes[0]!.pickupDate])).toEqual([
      [lunch(0).date, fresh[1], lunch(0).date], [lunch(2).date, fresh[0], lunch(2).date],
    ]);
  });

  it("accepts a day the dish is not made for, and leaves it to the review", async () => {
    await pick(fresh[0]!);
    await db()`update offers set status = 'stopped' where menu_id = ${fresh[0]!}
      and (pickup_start at time zone 'Asia/Tokyo')::date = ${lunch(1).date}::date`;
    try {
      expect(await place(fresh[0]!, lunch(1))).toBeNull();
      const { proposalId } = await get();
      const plan = (await proposals.getCurrentPlan(userId, proposalId!, "ja"))!;
      const review = reviewPlan(plan, { excludedAllergens: [], outOfArea: new Set(), rights: [], now: EARLY });
      expect(review.groups[0]!.lines[0]).toMatchObject({ ...lunch(1), problem: "day" });
      const [other] = await proposals.findReplacements(PREFS, plan, [lunch(1)], "ja", EARLY);
      expect(await proposals.replaceMeal(userId, PREFS, proposalId!, lunch(1), other!.dishes.map((d) => d.id), EARLY)).toBeNull();
      expect((await get()).meals[0]!.dishes[0]!.menuId).toBe(other!.dishes[0]!.menuId);
    } finally {
      await db()`update offers set status = 'open'`;
    }
  });

  it("places everything on free days, and does not touch the ones that have a day", async () => {
    await pick(...fresh, main, side);
    await place(fresh[0]!, lunch(1));
    expect(await draft.placeAll(userId, PREFS, EARLY)).toBeNull();
    const { meals, undecided } = await get();
    expect(undecided).toEqual([]);
    expect(meals.find((m) => m.date === lunch(1).date && m.mealTime === "lunch")!.dishes[0]!.menuId).toBe(fresh[0]);
    expect(meals.flatMap((m) => m.dishes)).toHaveLength(fresh.length + 2);
    // The wanted days are used first, and the side goes with the main
    for (const slot of [lunch(0), lunch(1), lunch(2)]) expect(meals).toContainEqual(expect.objectContaining(slot));
    expect(meals.find((m) => m.dishes[0]!.menuId === main)!.dishes[1]!.menuId).toBe(side);
  });

  it("adds a week from Plan without moving or repeating what is there", async () => {
    await pick(fresh[0]!, fresh[1]!);
    await place(fresh[0]!, lunch(0));
    const meal = async (menuId: string, slot: MealSlot) => ({ slot, offerIds: [await offerOn(menuId, slot)] });
    expect(await draft.addPlaced(userId, PREFS, [
      await meal(fresh[0]!, lunch(1)), await meal(fresh[1]!, lunch(1)), await meal(fresh[2]!, lunch(0)),
    ], EARLY)).toBeNull();
    // The third wanted a day that is taken
    expect(await days()).toEqual([[lunch(0).date, fresh[0]], [lunch(1).date, fresh[1]], [lunch(2).date, fresh[2]]]);
    expect(await waiting()).toEqual([]);
    expect(await draft.addPlaced(userId, PREFS, [{ slot: lunch(0), offerIds: [crypto.randomUUID()] }], EARLY)).toBe("unavailable");
  });

  it("moves the order to another week, by hand or once its week has begun", async () => {
    await pick(fresh[0]!);
    await place(fresh[0]!, lunch(2));
    expect(await draft.setWeek(userId, PREFS, addDays(MONDAY, 7), EARLY)).toBeNull();
    expect((await get()).meals).toMatchObject([{ ...lunch(9), dishes: [{ pickupDate: lunch(9).date }] }]);
    const later = new Date(`${addDays(MONDAY, 8)}T09:00:00+09:00`);
    const next = await draft.getDraft(userId, PREFS, "ja", later);
    expect(next.meals).toMatchObject([{ ...lunch(16), dishes: [{ pickupDate: lunch(16).date }] }]);
  });

  it("removes a dish wherever it is", async () => {
    await pick(fresh[0]!, fresh[1]!);
    await place(fresh[0]!, lunch(0));
    await draft.unpick(userId, fresh[0]!, undefined, EARLY);
    await draft.unpick(userId, fresh[1]!, undefined, EARLY);
    expect(await draft.getPickedMenus(userId)).toEqual([]);
  });

  it("keeps a dish that a shop stops, without a day, and reports price changes until they are accepted", async () => {
    await pick(fresh[0]!, fresh[1]!);
    await place(fresh[0]!, lunch(0));
    await place(fresh[1]!, lunch(1));
    await db()`update menus set price = price + 50 where id = ${fresh[1]!}`;
    await db()`update offers set status = 'stopped' where menu_id = ${fresh[0]!}`;
    const repriced = async () => (await proposals.getCurrentPlan(userId, (await get()).proposalId!, "ja"))!.repriced;
    try {
      expect(await days()).toEqual([[lunch(1).date, fresh[1]]]);
      expect((await get()).undecided).toMatchObject([{ menuId: fresh[0], offer: null }]);
      await draft.moveDay(userId, PREFS, lunch(1), lunch(2), EARLY);
      expect(await repriced()).toBe(true);
      await draft.repriceDraft(userId, EARLY);
      expect(await repriced()).toBe(false);
    } finally {
      await db()`update menus set price = price - 50 where id = ${fresh[1]!}`;
      await db()`update offers set status = 'open'`;
    }
  });

  it("loses nothing when two changes happen at once", async () => {
    await pick(fresh[0]!, fresh[1]!);
    expect(await Promise.all([place(fresh[0]!, lunch(0)), place(fresh[1]!, lunch(1))])).toEqual([null, null]);
    expect(await days()).toEqual([[lunch(0).date, fresh[0]], [lunch(1).date, fresh[1]]]);
  });

  describe("several servings of a dish", () => {
    const count = async (menuId = fresh[0]!) => (await draft.getPickedMenus(userId)).find((d) => d.menuId === menuId)?.count ?? 0;
    const thrice = () => pick(fresh[0]!, fresh[0]!, fresh[0]!);
    const datesOf = async () => (await days()).map(([date]) => date);

    it("go on different days, and moving or removing one leaves the others", async () => {
      await thrice();
      expect(await waiting()).toEqual([fresh[0], fresh[0], fresh[0]]);
      await place(fresh[0]!, lunch(4));
      expect(await waiting()).toHaveLength(2);
      // On top of itself nothing changes
      await place(fresh[0]!, lunch(4));
      expect([await waiting(), await datesOf()]).toEqual([[fresh[0], fresh[0]], [lunch(4).date]]);
      expect(await draft.placeAll(userId, PREFS, EARLY)).toBeNull();
      expect(await datesOf()).toEqual([lunch(0).date, lunch(1).date, lunch(4).date]);
      await draft.moveDay(userId, PREFS, lunch(4), lunch(2), EARLY);
      await draft.unplace(userId, fresh[0]!, lunch(1), EARLY);
      expect([await waiting(), await datesOf()]).toEqual([[fresh[0]], [lunch(0).date, lunch(2).date]]);
      await draft.unpick(userId, fresh[0]!, lunch(0), EARLY);
      expect([await waiting(), await datesOf()]).toEqual([[fresh[0]], [lunch(2).date]]);
      expect(await draft.unpick(userId, fresh[0]!, lunch(0), EARLY)).toBe("stale");
      expect(await count()).toBe(2);
      const { proposalId, subtotal } = await get();
      const plan = (await proposals.getCurrentPlan(userId, proposalId!, "ja"))!;
      expect(plan.meals).toHaveLength(1);
      expect(subtotal).toBe(plan.meals[0]!.price);
    });

    it("are taken out from the waiting ones first, then from the latest day", async () => {
      await thrice();
      await place(fresh[0]!, lunch(0));
      await place(fresh[0]!, lunch(1));
      const take = () => draft.unpick(userId, fresh[0]!, undefined, EARLY);
      await take();
      expect([await waiting(), await datesOf()]).toEqual([[], [lunch(0).date, lunch(1).date]]);
      expect(await draft.unpick(userId, fresh[0]!, null, EARLY)).toBe("stale");
      await take();
      expect(await datesOf()).toEqual([lunch(0).date]);
      await take();
      await take();
      expect(await count()).toBe(0);
    });

    it("stop at the most allowed, with and without a day", async () => {
      await pick(fresh[0]!);
      await place(fresh[0]!, lunch(0));
      const results = await Promise.all(Array.from({ length: 16 }, () => draft.pick(userId, fresh[0]!)));
      expect(results.filter((result) => result === "full")).toHaveLength(3);
      expect(await count()).toBe(14);
      expect(await draft.pick(userId, crypto.randomUUID())).toBe("unavailable");
    });

    it("are neither lost nor made by changes at the same time", async () => {
      await thrice();
      const results = await Promise.all([
        place(fresh[0]!, lunch(0)), place(fresh[0]!, lunch(1)), draft.pick(userId, fresh[0]!), draft.unpick(userId, fresh[0]!, null, EARLY),
      ]);
      expect(results).toEqual([null, null, null, null]);
      expect([await waiting(), await datesOf()]).toEqual([[fresh[0]], [lunch(0).date, lunch(1).date]]);
      // One left, wanted twice
      const last = await Promise.all([place(fresh[0]!, lunch(2)), draft.unpick(userId, fresh[0]!, null, EARLY)]);
      expect(last.filter((result) => result === "stale")).toHaveLength(1);
      expect(await count()).toBe(last[0] === null ? 3 : 2);
    });

    it("all stay through another week and when a shop stops the dish", async () => {
      await thrice();
      await place(fresh[0]!, lunch(0));
      await place(fresh[0]!, lunch(1));
      await draft.setWeek(userId, PREFS, addDays(MONDAY, 7), EARLY);
      expect([await waiting(), await datesOf()]).toEqual([[fresh[0]], [lunch(7).date, lunch(8).date]]);
      await db()`update offers set status = 'stopped' where menu_id = ${fresh[0]!}`;
      try {
        expect([await waiting(), await datesOf()]).toEqual([[fresh[0], fresh[0], fresh[0]], []]);
      } finally {
        await db()`update offers set status = 'open'`;
      }
    });

    it("share the stock of one delivery in the review, and join sides on different days", async () => {
      await pick(main, main, side, side);
      expect(await draft.placeAll(userId, PREFS, EARLY)).toBeNull();
      expect((await days()).map(([, ...menus]) => menus)).toEqual([[main, side], [main, side]]);
      const plan = (await proposals.getCurrentPlan(userId, (await get()).proposalId!, "ja"))!;
      const checks = { excludedAllergens: [], outOfArea: new Set<string>(), rights: [], now: EARLY };
      expect(reviewPlan(plan, checks)).toMatchObject({ blocked: false, subtotal: plan.meals.reduce((sum, m) => sum + m.price, 0) });
      plan.meals.forEach((meal) => { meal.dishes[0]!.remaining = 1; });
      const lines = reviewPlan(plan, checks).groups.flatMap((group) => group.lines);
      expect(lines.filter((line) => line.problem === "soldOut").map((line) => line.dish.menuId)).toEqual([main, main]);
    });

    it("add up when a guest's order joins a member's, up to the most allowed", async () => {
      const memberId = (await db()<{ id: string }[]>`
        insert into profiles (email) values (${`${crypto.randomUUID()}@example.com`}) returning id`)[0]!.id;
      const guestId = userId;
      await pick(...Array<string>(8).fill(fresh[0]!), fresh[1]!, fresh[1]!);
      await place(fresh[0]!, lunch(0));
      await place(fresh[1]!, lunch(1));
      const { proposalId } = await get();
      userId = memberId;
      await pick(...Array<string>(9).fill(fresh[0]!), fresh[1]!, fresh[1]!);
      await place(fresh[1]!, lunch(0));
      await proposals.movePlan(guestId, memberId, proposalId!);
      expect([await count(), await count(fresh[1])]).toEqual([14, 4]);
      expect(await days()).toEqual([[lunch(0).date, fresh[0]], [lunch(1).date, fresh[1]]]);
    });
  });

  it("is neither the suggestion nor a saved plan, and other people cannot change it", async () => {
    await pick(fresh[0]!);
    await place(fresh[0]!, lunch(0));
    expect(await db()`select 1 from chat_messages where user_id = ${userId}`).toHaveLength(0);
    expect(await proposals.getSavedPlans(userId, "ja")).toEqual([]);
    expect(await draft.placeDish(await newUser(), PREFS, fresh[0]!, lunch(1), EARLY)).toBe("stale");
  });

  it("places everything for a guest who only picked dishes and has no preferences", async () => {
    await db()`insert into settings (key, value) values ('mode:guests', '{"registration": "first-order", "planning": "standard"}'), ('mode', '"guests"')`;
    try {
      const guest = await auth.startGuest();
      await Promise.all(fresh.slice(0, 3).map((id) => draft.pick(guest.id, id)));
      const { userId: id, prefs, answered } = await viewer.getViewer();
      expect([id, answered]).toEqual([guest.id, false]);
      expect((await draft.getDraft(id!, prefs, "ja")).undecided).toHaveLength(3);
      expect(await draft.placeAll(id!, prefs)).toBeNull();
      expect(await draft.getDraft(id!, prefs, "ja")).toMatchObject({ undecided: [], meals: [{}, {}, {}] });
    } finally {
      await db()`insert into settings (key, value) values ('mode', '"standard"')`;
    }
  });

  it("joins the guest's order with the member's after login", async () => {
    const memberId = (await db()<{ id: string }[]>`
      insert into profiles (email) values (${`${crypto.randomUUID()}@example.com`}) returning id`)[0]!.id;
    const guestId = userId;
    await pick(fresh[0]!, fresh[1]!);
    await place(fresh[0]!, lunch(0));
    const { proposalId } = await get();
    userId = memberId;
    await pick(fresh[2]!);
    await place(fresh[2]!, lunch(0));
    await proposals.movePlan(guestId, memberId, proposalId!);
    expect(await days()).toEqual([[lunch(0).date, fresh[0]]]);
    expect(await waiting()).toEqual([fresh[1], fresh[2]].sort());
  });
});
