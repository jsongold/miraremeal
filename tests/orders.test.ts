import { existsSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { db as Db } from "@/lib/db";
import { addDays, jstDate, mondayOf } from "@/lib/dates";
import {
  addMonths, byEatingDay, byReceiving, calendarEntries, monthDays, parseMonth, type Right,
} from "@/lib/order-views";
import type * as Orders from "@/lib/orders";
import type * as Proposals from "@/lib/proposals";
import type * as Saved from "@/lib/saved";
import type { PanelConditions, Preferences } from "@/lib/types";
import { resetDatabase } from "../scripts/reset";
import { storedPlans, storePlan } from "./stored-plans";

const SUNDAY = new Date("2027-01-03T18:00:00+09:00");
function right(id: string, date: string, over: Partial<Right> = {}, item: Partial<Right["item"]> = {}): Right {
  return {
    id, offerId: id, date, status: "valid", ...over,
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
    expect(week).toMatchObject({ weekStart: "2027-01-04", count: 3, price: 940, minutes: 12 });
    expect(week!.days.map((d) => [d.date, d.kcal, d.rights.length])).toEqual([["2027-01-05", 600, 2], ["2027-01-06", 300, 1]]);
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

describe("saved items and rights", () => {
  const MONDAY = addDays(mondayOf(jstDate(new Date())), 7);
  const EARLY = new Date(`${addDays(MONDAY, -5)}T09:00:00+09:00`);
  const PREFS: Preferences = {
    areaId: "sample", days: [0, 1, 2], mealBudget: 1200, maxEffort: "heat", priorities: [],
    excludedAllergens: [], nutritionGoal: "balance", receive: [], suggestionsEnabled: false,
  };
  const CONDITIONS: PanelConditions = {
    mode: "plan", days: [0, 1, 2], budget: 1200, kinds: [], goal: "balance", maxEffort: "heat",
    priorities: [],
  };
  let db: typeof Db;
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

  it("likes an item once and takes it back, invisible to others", async () => {
    const [menu] = await db()<{ menuId: string; allergens: string[] }[]>`
      select menu_id, allergens from offer_details where cardinality(allergens) > 0 and level = 4 limit 1`;
    expect(await saved.setLike(userId, menu!.menuId, true)).toBe(true);
    expect(await saved.setLike(userId, menu!.menuId, true)).toBe(true);
    expect(await saved.setLike(userId, crypto.randomUUID(), true)).toBe(false);
    const [item] = await saved.getLikedItems(userId, PREFS, "ja", EARLY);
    expect(item).toMatchObject({ menuId: menu!.menuId, offer: { menuId: menu!.menuId } });
    expect(await saved.getLikedItems(await newUser(), PREFS, "ja", EARLY)).toEqual([]);

    // An item that now has an excluded allergen stays, but says so
    const [excluded] = await saved.getLikedItems(userId, { ...PREFS, excludedAllergens: menu!.allergens }, "ja", EARLY);
    expect(excluded!.misfit).toBe("excluded");

    // Nobody can tell for an item without registered allergens, so it is not offered to someone who leaves some out
    const [unknown] = await db()<{ menuId: string }[]>`select menu_id from offer_details where cardinality(allergens) = 0 limit 1`;
    await saved.setLike(userId, unknown!.menuId, true);
    const misfitFor = async (excludedAllergens: string[]) =>
      (await saved.getLikedItems(userId, { ...PREFS, excludedAllergens }, "ja", EARLY)).find((i) => i.menuId === unknown!.menuId)!.misfit;
    expect([await misfitFor([]), await misfitFor(["shrimp"])]).toEqual([null, "unregistered"]);
    expect(await saved.setLike(userId, unknown!.menuId, false)).toBe(true);

    expect(await saved.setLike(userId, menu!.menuId, false)).toBe(true);
    expect(await saved.getLikedItems(userId, PREFS, "ja", EARLY)).toEqual([]);
  });

  it("lists only saved plans", async () => {
    await storePlan(userId, PREFS, CONDITIONS, EARLY);
    expect(await proposals.getSavedPlans(userId, "ja")).toEqual([]);
    const [entry] = await storedPlans(userId);
    expect(await proposals.savePlan(userId, entry!.proposalId, true, EARLY)).toBeNull();
    const [plan] = await proposals.getSavedPlans(userId, "ja");
    expect(plan!.meals).toHaveLength(3);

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
