import { existsSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type * as Chat from "@/lib/chat";
import type { db as Db } from "@/lib/db";
import { addDays, jstDate, mondayOf } from "@/lib/dates";
import {
  addMonths, byEatingDay, byReceiving, calendarEntries, closedMeals, monthDays, parseMonth, type Right,
  sortIdeas, sortPlans,
} from "@/lib/order-views";
import type * as Orders from "@/lib/orders";
import type * as Proposals from "@/lib/proposals";
import type * as Saved from "@/lib/saved";
import type { Offer, PanelConditions, Plan, Preferences } from "@/lib/types";
import { resetDatabase } from "../scripts/reset";

const SUNDAY = new Date("2027-01-03T18:00:00+09:00");
function right(id: string, date: string, over: Partial<Right> = {}, item: Partial<Right["item"]> = {}): Right {
  return {
    id, offerId: id, date, mealTime: "lunch", status: "valid", ...over,
    item: {
      name: id, price: 400, image: null, level: 2, method: "delivery", homeMinutes: 5, needsCooking: false,
      cookingSteps: [], storageId: "chilled", kcal: 300, protein: 20, salt: 1, providerName: "惣菜ひなた",
      pickupStart: SUNDAY, pickupEnd: SUNDAY, consumeBy: SUNDAY, ...item,
    },
  };
}

describe("ordered view", () => {
  const rights = [
    right("さば", "2027-01-05"), right("ごはん", "2027-01-05", {}, { price: 140, homeMinutes: 2 }),
    right("弁当", "2027-01-06", {}, { method: "pickup", providerName: "まるやま食堂", pickupStart: new Date("2027-01-06T11:00:00+09:00") }),
    right("来週", "2027-01-12"),
  ];

  it("shows daily nutrition and the weekly total by day to eat", () => {
    const [week, next] = byEatingDay(rights);
    expect(week).toMatchObject({ weekStart: "2027-01-04", mealCount: 2, price: 940, minutes: 12 });
    expect(week!.days.map((d) => [d.date, d.kcal, d.meals.length])).toEqual([["2027-01-05", 600, 1], ["2027-01-06", 300, 1]]);
    expect(next!.weekStart).toBe("2027-01-11");
  });

  it("groups the same delivery by day to receive", () => {
    expect(byReceiving(rights).map((g) => g.map((r) => r.id))).toEqual([["さば", "ごはん", "来週"], ["弁当"]]);
  });
});

describe("calendar", () => {
  it("starts weeks on Monday and leaves days outside the month empty", () => {
    const days = monthDays("2027-01");
    expect(days).toHaveLength(35);
    expect(days.slice(0, 5)).toEqual([null, null, null, null, "2027-01-01"]);
    expect(days.at(-1)).toBe("2027-01-31");
    expect(monthDays("2027-02")).toHaveLength(28);
  });

  it("moves across years, and falls back to this month beyond a year or for invalid values", () => {
    expect(addMonths("2027-01", -1)).toBe("2026-12");
    expect(parseMonth("2026-12", "2027-01-03")).toBe("2026-12");
    for (const wrong of ["2029-01", "2027-13", "x", undefined]) expect(parseMonth(wrong, "2027-01-03")).toBe("2027-01");
  });
});

describe("saved order", () => {
  const NOW = new Date("2027-01-01T00:00:00+09:00");
  const dish = (day: number, homeMinutes = 0) =>
    ({ orderDeadline: new Date(`2027-01-0${day}T18:00:00+09:00`), remaining: 1, allergens: day === 9 ? ["egg"] : [], homeMinutes }) as unknown as Offer;

  it("puts plans with the nearest open deadline first and closed plans last", () => {
    const plan = (groupId: string, ...days: number[]) =>
      ({ groupId, meals: days.map((day) => ({ dishes: [dish(day)] })) }) as unknown as Plan;
    const plans = [plan("closed", 9), plan("empty"), plan("later", 5), plan("partly closed", 9, 3), plan("soon", 2)];
    expect(sortPlans(plans, ["egg"], NOW).map((p) => p.groupId)).toEqual(["soon", "partly closed", "later", "closed", "empty"]);
  });

  it("sorts ideas by deadline, price or work and keeps closed ones last", () => {
    const idea = (menuId: string, price: number, offer: Offer | null) => ({ menuId, name: menuId, image: null, price, offer });
    const items = [idea("closed", 100, null), idea("a", 900, dish(4, 0)), idea("b", 300, dish(3, 10)), idea("c", 500, dish(2, 5))];
    const order = (by: Parameters<typeof sortIdeas>[1]) => sortIdeas(items, by).map((i) => i.menuId).join();
    expect([order("deadline"), order("price"), order("ease")]).toEqual(["c,b,a,closed", "b,c,a,closed", "a,c,b,closed"]);
  });
});

describe("saved items and rights", () => {
  const MONDAY = addDays(mondayOf(jstDate(new Date())), 7);
  const EARLY = new Date(`${addDays(MONDAY, -5)}T09:00:00+09:00`);
  const PREFS: Preferences = {
    areaId: "sample", lunchDays: [0, 1, 2], dinnerDays: [], weeklyBudget: 6000, maxEffort: "heat", priorities: [],
    excludedAllergens: [], nutritionGoal: "balance", freshMethod: "pickup", suggestionsEnabled: false,
  };
  const CONDITIONS: PanelConditions = {
    mode: "plan", lunchDays: [0, 1, 2], dinnerDays: [], budget: 6000, kind: "any", goal: "balance", maxEffort: "heat",
    priorities: [], method: "any",
  };
  let db: typeof Db;
  let chat: typeof Chat;
  let proposals: typeof Proposals;
  let saved: typeof Saved;
  let orders: typeof Orders;
  let userId: string;
  const newUser = async () => (await db()<{ id: string }[]>`insert into profiles default values returning id`)[0]!.id;

  beforeAll(async () => {
    if (existsSync(".env.local")) process.loadEnvFile(".env.local");
    const url = process.env.TEST_DATABASE_URL;
    if (!url) throw new Error("TEST_DATABASE_URL is not set");
    await resetDatabase(url);
    process.env.DATABASE_URL = url;
    ({ db } = await import("@/lib/db"));
    chat = await import("@/lib/chat");
    proposals = await import("@/lib/proposals");
    saved = await import("@/lib/saved");
    orders = await import("@/lib/orders");
  });
  beforeEach(async () => {
    userId = await newUser();
  });
  afterAll(async () => {
    await db?.().end();
  });

  it("saves and unsaves an item, invisible to others", async () => {
    const [menu] = await db()<{ menuId: string; allergens: string[] }[]>`
      select menu_id, allergens from offer_details where cardinality(allergens) > 0 and level = 4 limit 1`;
    expect(await saved.saveItem(userId, menu!.menuId, true)).toBe(true);
    expect(await saved.saveItem(userId, menu!.menuId, true)).toBe(true);
    const [item] = await saved.getSavedItems(userId, PREFS, "ja", EARLY);
    expect(item).toMatchObject({ menuId: menu!.menuId, offer: { menuId: menu!.menuId } });
    expect(await saved.getSavedItems(await newUser(), PREFS, "ja", EARLY)).toEqual([]);

    // An item that now has an excluded allergen stays, but is marked as not orderable
    const [excluded] = await saved.getSavedItems(userId, { ...PREFS, excludedAllergens: menu!.allergens }, "ja", EARLY);
    expect(excluded!.offer).toBeNull();

    expect(await saved.saveItem(userId, menu!.menuId, false)).toBe(true);
    expect(await saved.getSavedItems(userId, PREFS, "ja", EARLY)).toEqual([]);
    expect(await saved.saveItem(userId, crypto.randomUUID(), true)).toBe(false);
  });

  it("lists only saved plans and counts meals that cannot be ordered", async () => {
    await chat.searchByPanel(userId, PREFS, CONDITIONS, EARLY);
    expect(await proposals.getSavedPlans(userId, "ja")).toEqual([]);
    const [entry] = (await chat.getChat(userId, "ja")).flatMap((e) => (e.kind === "proposal" ? [e.plan] : []));
    expect(await proposals.savePlan(userId, entry!.proposalId, true, EARLY)).toBeNull();
    const [plan] = await proposals.getSavedPlans(userId, "ja");
    expect(plan!.meals).toHaveLength(3);
    expect(closedMeals(plan!, [], EARLY)).toBe(0);
    expect(closedMeals(plan!, [], new Date(`${addDays(MONDAY, 6)}T09:00:00+09:00`))).toBe(3);
    expect(closedMeals(plan!, plan!.meals[0]!.dishes[0]!.allergens, EARLY)).toBeGreaterThan(0);
    expect(closedMeals({ ...plan!, gone: 1 }, [], EARLY)).toBe(1);

    // Only upcoming days are shown, with ordered dishes first
    const first = plan!.meals[0]!.date;
    const entries = calendarEntries([right("注文", first)], [plan!], addDays(first, -1));
    expect(entries.get(first)!.map((e) => e.status)).toEqual(["valid", "saved"]);
    expect(calendarEntries([], [plan!], addDays(first, 1)).has(first)).toBe(false);
  });

  it("lets only the owner read rights, and what was ordered cannot change", async () => {
    const [offer] = await db()<{ id: string }[]>`select id from offers limit 1`;
    const item = { ...right("x", MONDAY).item, name: "注文したときの名前", nameTranslations: { en: "Old name" } };
    const insert = (user: string) => db()`insert into rights ${db()({
      userId: user, offerId: offer!.id, eatDate: MONDAY, mealTime: "lunch", item: db().json(JSON.parse(JSON.stringify(item))),
    })}`;
    await insert(userId);
    await insert(await newUser());
    const rights = await orders.getRights(userId, MONDAY, null, "en");
    expect(rights).toMatchObject([{ date: MONDAY, status: "valid", item: { name: "Old name", price: 400, pickupStart: SUNDAY } }]);
    expect(await orders.getRights(userId, addDays(MONDAY, 1), null, "ja")).toEqual([]);
    await expect(db()`update rights set item = '{}' where user_id = ${userId}`).rejects.toThrow();
  });
});
