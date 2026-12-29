import { existsSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type * as Auth from "@/lib/auth";
import { reviewPlan } from "@/lib/checkout";
import { addDays, jstDate, mondayOf } from "@/lib/dates";
import type { db as Db } from "@/lib/db";
import type * as Drafts from "@/lib/order-draft";
import type * as Proposals from "@/lib/proposals";
import type * as Saved from "@/lib/saved";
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
  const place = (menuId: string, to: MealSlot) => draft.placeDish(userId, PREFS, menuId, to, EARLY);
  const days = async () => (await get()).meals.map((m) => [m.date, ...m.dishes.map((d) => d.menuId)]);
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
    expect(await get()).toMatchObject({ proposalId: null, weekStart: MONDAY, meals: [], slots: [lunch(0), lunch(1), lunch(2)] });
    expect(await place(fresh[0]!, lunch(0))).toBeNull();
    // A day outside the preferences is fine too, and is shown while it has a dish
    expect(await draft.moveDay(userId, PREFS, lunch(0), lunch(5), EARLY)).toBeNull();
    const moved = await get();
    expect(moved.meals).toMatchObject([{ ...lunch(5), dishes: [{ menuId: fresh[0], pickupDate: lunch(5).date }] }]);
    expect(moved.slots).toContainEqual(lunch(5));
    expect(await draft.takeOff(userId, lunch(5), undefined, EARLY)).toBeNull();
    expect(await get()).toMatchObject({ proposalId: null, meals: [] });
    expect(await draft.takeOff(userId, lunch(5), undefined, EARLY)).toBe("stale");
    expect(await likes()).toEqual([fresh[0], fresh[1]].sort());
  });

  it("puts one dish on three days, and replacing or removing one leaves the others", async () => {
    await like(fresh[0]!, fresh[1]!);
    for (const day of [0, 1, 2]) await place(fresh[0]!, lunch(day));
    const { subtotal, meals } = await get();
    expect(await days()).toEqual([0, 1, 2].map((day) => [lunch(day).date, fresh[0]]));
    expect(subtotal).toBe(3 * meals[0]!.dishes[0]!.price);
    await place(fresh[1]!, lunch(1));
    await draft.takeOff(userId, lunch(0), undefined, EARLY);
    expect(await days()).toEqual([[lunch(1).date, fresh[1]], [lunch(2).date, fresh[0]]]);
    const plan = (await proposals.getCurrentPlan(userId, (await get()).proposalId!, "ja"))!;
    expect(plan.meals).toHaveLength(2);
  });

  it("keeps the week when a like is taken back, but does not place the dish again", async () => {
    await like(fresh[0]!);
    await place(fresh[0]!, lunch(0));
    await saved.setLike(userId, fresh[0]!, false);
    expect(await get()).toMatchObject({ liked: [], meals: [{ dishes: [{ menuId: fresh[0] }] }] });
    expect(await place(fresh[0]!, lunch(1))).toBe("stale");
    expect(await draft.moveDay(userId, PREFS, lunch(0), lunch(1), EARLY)).toBeNull();
  });

  it("lets sides join a main, each once, and takes off only one of them", async () => {
    await like(fresh[0]!, main, side);
    for (const id of [fresh[0]!, side, main, side]) await place(id, lunch(1));
    expect(await days()).toEqual([[lunch(1).date, main, side]]);
    await draft.takeOff(userId, lunch(1), side, EARLY);
    expect(await days()).toEqual([[lunch(1).date, main]]);
  });

  it("swaps two days, with the offers of the new days", async () => {
    await like(fresh[0]!, fresh[1]!);
    await place(fresh[0]!, lunch(0));
    await place(fresh[1]!, lunch(2));
    expect(await draft.moveDay(userId, PREFS, lunch(0), lunch(2), EARLY)).toBeNull();
    const { meals } = await get();
    expect(meals.map((m) => [m.date, m.dishes[0]!.menuId, m.dishes[0]!.pickupDate])).toEqual([
      [lunch(0).date, fresh[1], lunch(0).date], [lunch(2).date, fresh[0], lunch(2).date],
    ]);
  });

  it("accepts a day the dish is not made for, and leaves it to the review", async () => {
    await like(fresh[0]!);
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

  it("fills the empty days with liked dishes that are not in the week, each once", async () => {
    await like(fresh[0]!, fresh[1]!, side);
    await place(fresh[0]!, lunch(1));
    expect(await draft.fillWeek(userId, PREFS, EARLY)).toBeNull();
    expect(await days()).toEqual([[lunch(0).date, fresh[1]], [lunch(1).date, fresh[0]]]);
    expect(await draft.fillWeek(userId, PREFS, EARLY)).toBe("noDay");
    // Never more than the wanted days
    await like(...fresh);
    expect(await draft.fillWeek(userId, PREFS, EARLY)).toBeNull();
    const menus = (await days()).map(([, menuId]) => menuId);
    expect([menus.length, new Set(menus).size]).toEqual([3, 3]);
  });

  it("adds a week from Plan without moving or repeating what is there", async () => {
    await like(fresh[0]!, fresh[1]!);
    await place(fresh[0]!, lunch(0));
    const meal = async (menuId: string, slot: MealSlot) => ({ slot, offerIds: [await offerOn(menuId, slot)] });
    expect(await draft.addPlaced(userId, PREFS, [
      await meal(fresh[0]!, lunch(1)), await meal(fresh[1]!, lunch(1)), await meal(fresh[2]!, lunch(0)),
    ], EARLY)).toBeNull();
    // The third wanted a day that is taken
    expect(await days()).toEqual([[lunch(0).date, fresh[0]], [lunch(1).date, fresh[1]], [lunch(2).date, fresh[2]]]);
    expect(await draft.addPlaced(userId, PREFS, [{ slot: lunch(0), offerIds: [crypto.randomUUID()] }], EARLY)).toBe("unavailable");
  });

  it("moves the order to another week, by hand or once its week has begun", async () => {
    await like(fresh[0]!);
    await place(fresh[0]!, lunch(2));
    expect(await draft.setWeek(userId, PREFS, addDays(MONDAY, 7), EARLY)).toBeNull();
    expect((await get()).meals).toMatchObject([{ ...lunch(9), dishes: [{ pickupDate: lunch(9).date }] }]);
    const later = new Date(`${addDays(MONDAY, 8)}T09:00:00+09:00`);
    const next = await draft.getDraft(userId, PREFS, "ja", later);
    expect(next.meals).toMatchObject([{ ...lunch(16), dishes: [{ pickupDate: lunch(16).date }] }]);
  });

  it("tells that a shop stopped a dish, and reports price changes until they are accepted", async () => {
    await like(fresh[0]!, fresh[1]!);
    await place(fresh[0]!, lunch(0));
    await place(fresh[1]!, lunch(1));
    await db()`update menus set price = price + 50 where id = ${fresh[1]!}`;
    await db()`update offers set status = 'stopped' where menu_id = ${fresh[0]!}`;
    const repriced = async () => (await proposals.getCurrentPlan(userId, (await get()).proposalId!, "ja"))!.repriced;
    try {
      expect(await days()).toEqual([[lunch(1).date, fresh[1]]]);
      const { gone, liked } = await get();
      expect([gone, liked.find((item) => item.menuId === fresh[0])!.offer]).toEqual([1, null]);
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
    await like(fresh[0]!, fresh[1]!);
    expect(await Promise.all([place(fresh[0]!, lunch(0)), place(fresh[1]!, lunch(1))])).toEqual([null, null]);
    expect(await days()).toEqual([[lunch(0).date, fresh[0]], [lunch(1).date, fresh[1]]]);
  });

  it("shares the stock of one delivery among the days in the review", async () => {
    await like(main);
    await place(main, lunch(0));
    await place(main, lunch(1));
    const plan = (await proposals.getCurrentPlan(userId, (await get()).proposalId!, "ja"))!;
    const checks = { excludedAllergens: [], outOfArea: new Set<string>(), rights: [], now: EARLY };
    expect(reviewPlan(plan, checks)).toMatchObject({ blocked: false, subtotal: plan.meals.reduce((sum, m) => sum + m.price, 0) });
    plan.meals.forEach((meal) => { meal.dishes[0]!.remaining = 1; });
    const lines = reviewPlan(plan, checks).groups.flatMap((group) => group.lines);
    expect(lines.map((line) => line.problem)).toEqual(["soldOut", "soldOut"]);
  });

  it("is neither the suggestion nor a saved plan, and other people cannot change it", async () => {
    await like(fresh[0]!);
    await place(fresh[0]!, lunch(0));
    const other = await newUser();
    expect(await saved.getLikes(other)).toEqual([]);
    await saved.setLike(other, fresh[0]!, false);
    expect(await likes()).toEqual([fresh[0]]);
    expect(await db()`select 1 from chat_messages where user_id = ${userId}`).toHaveLength(0);
    expect(await proposals.getSavedPlans(userId, "ja")).toEqual([]);
    expect(await draft.placeDish(other, PREFS, fresh[0]!, lunch(1), EARLY)).toBe("stale");
  });

  it("fills the week for a guest who only liked dishes and has no preferences", async () => {
    await db()`insert into settings (key, value) values ('mode:guests', '{"registration": "first-order", "planning": "standard"}'), ('mode', '"guests"')`;
    try {
      const guest = await auth.startGuest();
      await Promise.all(fresh.slice(0, 3).map((id) => saved.setLike(guest.id, id, true)));
      const { userId: id, prefs, answered } = await viewer.getViewer();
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
    await place(fresh[0]!, lunch(0));
    const { proposalId } = await get();
    userId = memberId;
    await like(fresh[2]!);
    await place(fresh[2]!, lunch(0));
    await saved.setLike(memberId, fresh[2]!, false);
    await proposals.movePlan(guestId, memberId, proposalId!);
    expect(await days()).toEqual([[lunch(0).date, fresh[0]]]);
    expect(await likes()).toEqual([fresh[0], fresh[1], fresh[2]].sort());
  });
});
