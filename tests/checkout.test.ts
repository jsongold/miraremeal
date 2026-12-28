import { existsSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type Address, parseAddress } from "@/lib/address-fields";
import type * as Addresses from "@/lib/addresses";
import type * as Auth from "@/lib/auth";
import type * as Chat from "@/lib/chat";
import { reviewPlan } from "@/lib/checkout";
import { addDays, jstDate, mondayOf } from "@/lib/dates";
import type { db as Db } from "@/lib/db";
import type { Right } from "@/lib/order-views";
import type * as Offers from "@/lib/offers";
import type * as Prefs from "@/lib/preferences";
import type * as Proposals from "@/lib/proposals";
import type { SearchConditions, Plan, Preferences } from "@/lib/types";
import { resetDatabase } from "../scripts/reset";
import { storedPlans } from "./stored-plans";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
    delete: (name: string) => jar.delete(name),
  }),
}));

const ADDRESS: Address = {
  name: "見本 太郎", postalCode: "1000001", address: "東京都見本区1-2-3", building: "", phone: "0312345678",
};

describe("delivery address form", () => {
  it("normalizes full-width and hyphenated numbers", () => {
    expect(parseAddress({ ...ADDRESS, name: " 見本 太郎\n", postalCode: "１００－０００１", phone: "03-1234-5678" }))
      .toEqual({ address: ADDRESS });
  });

  it("returns the fields to fix. The building may be empty", () => {
    expect(parseAddress({ name: "", postalCode: "123", address: "あ".repeat(201), building: null, phone: "abc" }))
      .toEqual({ wrong: ["name", "postalCode", "address", "phone"] });
  });
});

describe("order review", () => {
  const MONDAY = addDays(mondayOf(jstDate(new Date())), 7);
  const EARLY = new Date(`${addDays(MONDAY, -5)}T09:00:00+09:00`);
  const PREFS: Preferences = {
    areaId: "sample", lunchDays: [0, 1, 2], dinnerDays: [], mealBudget: 1200, maxEffort: "heat", priorities: [],
    excludedAllergens: [], nutritionGoal: "balance", freshMethod: "delivery", suggestionsEnabled: true,
  };
  const CONDITIONS: SearchConditions = {
    freshMethod: PREFS.freshMethod,
    mode: "plan", lunchDays: [0, 1, 2], dinnerDays: [], budget: 1200, kind: "any", goal: "balance", maxEffort: "heat",
    priorities: [], method: "delivery",
  };
  let db: typeof Db;
  let auth: typeof Auth;
  let chat: typeof Chat;
  let offers: typeof Offers;
  let prefs: typeof Prefs;
  let proposals: typeof Proposals;
  let addresses: typeof Addresses;
  let userId: string;
  let plan: Plan;
  const plansOf = (id: string) => storedPlans(id);
  const check = (over: Partial<Parameters<typeof reviewPlan>[1]> = {}, of = plan) =>
    reviewPlan(of, { excludedAllergens: [], outOfArea: new Set(), rights: [], now: EARLY, ...over });

  beforeAll(async () => {
    if (existsSync(".env.local")) process.loadEnvFile(".env.local");
    const url = process.env.TEST_DATABASE_URL;
    if (!url) throw new Error("TEST_DATABASE_URL is not set");
    await resetDatabase(url);
    Object.assign(process.env, { DATABASE_URL: url, AUTH_SECRET: "test", AUTH_MODE: "dev" });
    delete process.env.VERCEL;
    ({ db } = await import("@/lib/db"));
    auth = await import("@/lib/auth");
    chat = await import("@/lib/chat");
    offers = await import("@/lib/offers");
    prefs = await import("@/lib/preferences");
    proposals = await import("@/lib/proposals");
    addresses = await import("@/lib/addresses");
  });
  beforeEach(async () => {
    jar.clear();
    ({ id: userId } = await auth.startGuest());
    await prefs.savePreferences(userId, PREFS);
    await chat.buildSuggestion(userId, PREFS, CONDITIONS, EARLY);
    plan = (await plansOf(userId))[0]!;
  });
  afterAll(async () => {
    await db?.().end();
  });

  it("groups by seller and delivery, and the fees add up", () => {
    const review = check();
    expect(review).toMatchObject({ changed: false, blocked: false, needsAddress: true, total: plan.total, duplicates: [] });
    expect(review.groups.reduce((sum, g) => sum + g.shipping, 0)).toBe(review.shipping);
    expect(review.groups.flatMap((g) => g.lines)).toHaveLength(plan.meals.flatMap((m) => m.dishes).length);
  });

  it("marks dishes that conflict with allergens, deadlines, stock or area as not orderable", async () => {
    const dish = plan.meals.flatMap((m) => m.dishes).find((d) => d.allergens.length > 0)!;
    const problems = (review: ReturnType<typeof check>) =>
      review.groups.flatMap((g) => g.lines).filter((l) => l.dish.id === dish.id).map((l) => l.problem);
    expect(problems(check({ excludedAllergens: dish.allergens }))).toContain("excluded");
    expect(problems(check({ now: dish.orderDeadline }))).toContain("closed");
    const empty = { ...plan, meals: plan.meals.map((m) => ({ ...m, dishes: m.dishes.map((d) => ({ ...d, remaining: 0 })) })) };
    expect(problems(check({}, empty))).toContain("soldOut");
    expect(await offers.findOutOfArea([dish.id], "sample")).toEqual(new Set());
    const outOfArea = await offers.findOutOfArea([dish.id], "elsewhere");
    expect(problems(check({ outOfArea }))).toContain("area");
    expect(check({ outOfArea }).blocked).toBe(true);
  });

  it("warns about a meal that is already ordered, but not about finished orders", () => {
    const slot = { date: plan.meals[0]!.date, mealTime: plan.meals[0]!.mealTime };
    const right = { ...slot, id: "x", offerId: "x", status: "valid", item: {} } as Right;
    expect(check({ rights: [right] }).duplicates).toEqual([slot]);
    expect(check({ rights: [{ ...right, status: "sold" }] }).duplicates).toEqual([]);
  });

  it("asks to review a new version when a price changes, and the old one stops working", async () => {
    const { menuId } = plan.meals[0]!.dishes[0]!;
    await db()`update menus set price = price + 50 where id = ${menuId}`;
    try {
      const now = (await proposals.getCurrentPlan(userId, plan.proposalId, "ja"))!;
      expect(check({}, now)).toMatchObject({ changed: true, total: plan.total + 50, proposedTotal: plan.total });
      const other = await auth.startGuest();
      expect(await proposals.repricePlan(other.id, plan.proposalId, EARLY)).toBeNull();
      const next = await proposals.repricePlan(userId, plan.proposalId, EARLY);
      const fresh = (await proposals.getCurrentPlan(userId, next!, "ja"))!;
      expect(check({}, fresh)).toMatchObject({ changed: false, total: plan.total + 50 });
      expect(await proposals.repricePlan(userId, plan.proposalId, EARLY)).toBeNull();
      expect(await proposals.getCurrentPlan(userId, plan.proposalId, "ja")).toBeNull();
    } finally {
      await db()`update menus set price = price - 50 where id = ${menuId}`;
    }
  });

  it("flags dish price changes that cancel out within one meal", async () => {
    // One meal made of a main with sides, so that no other meal shares the dishes
    await db()`update offers set status = 'stopped' where menu_id in (select id from menus where role = 'set')`;
    try {
      await chat.buildSuggestion(userId, PREFS, { ...CONDITIONS, lunchDays: [0] }, EARLY);
    } finally {
      await db()`update offers set status = 'open'`;
    }
    plan = (await plansOf(userId)).at(-1)!;
    const [up, down] = plan.meals[0]!.dishes;
    const shift = async (by: number) => {
      await db()`update menus set price = price + ${by} where id = ${up!.menuId}`;
      await db()`update menus set price = price - ${by} where id = ${down!.menuId}`;
    };
    await shift(50);
    try {
      const now = (await proposals.getCurrentPlan(userId, plan.proposalId, "ja"))!;
      expect(check({}, now).changed).toBe(true);
      const next = await proposals.repricePlan(userId, plan.proposalId, EARLY);
      expect(check({}, (await proposals.getCurrentPlan(userId, next!, "ja"))!).changed).toBe(false);
    } finally {
      await shift(-50);
    }
  });

  describe("moving meals", () => {
    const FRESH = { ...PREFS, maxEffort: "none", freshMethod: "pickup" } as const;
    const current = async () => (await plansOf(userId)).at(-1)!;
    const slotOf = ({ date, mealTime }: Plan["meals"][number]) => ({ date, mealTime });
    const menus = (of: Plan) => of.meals.map((m) => m.dishes.map((d) => d.menuId).join());
    const move = (from: Plan["meals"][number], to: { date: string; mealTime: "lunch" | "dinner" }, id = plan.proposalId, who = userId) =>
      proposals.moveMeal(who, FRESH, id, slotOf(from), to, EARLY);
    /** Runs with no offers of the menu on the day */
    const without = async (menuId: string, date: string, work: () => Promise<void>) => {
      await db()`update offers set status = 'stopped' where menu_id = ${menuId} and (pickup_start at time zone 'Asia/Tokyo')::date = ${date}::date`;
      try {
        await work();
      } finally {
        await db()`update offers set status = 'open'`;
      }
    };

    beforeEach(async () => {
      await chat.buildSuggestion(userId, FRESH, { ...CONDITIONS, freshMethod: FRESH.freshMethod, maxEffort: "none", method: "pickup" }, EARLY);
      plan = await current();
      expect(plan.meals.map((m) => m.dishes[0]!.level)).toEqual([4, 4, 4]);
    });

    it("swaps two days in a new version, with the offers of the new days", async () => {
      const [first, second, third] = plan.meals;
      expect(await move(first!, slotOf(third!))).toBeNull();
      const next = await current();
      expect(next.groupId).toBe(plan.groupId);
      expect(next.proposalId).not.toBe(plan.proposalId);
      expect(menus(next)).toEqual(menus(plan).reverse());
      expect(next.meals.map((m) => m.dishes[0]!.pickupDate)).toEqual(plan.meals.map((m) => m.date));
      expect(next.meals[1]).toEqual(second);
      expect(next.notice).toMatchObject({ action: "edit", movedFrom: slotOf(first!), swapped: true, date: third!.date });
      expect(check({}, next)).toMatchObject({ blocked: false, changed: false });
      // The old version can no longer change
      expect(await move(first!, slotOf(third!))).toBe("stale");
    });

    it("moves to an empty day, but not outside the week, onto itself or in another person's plan", async () => {
      const [first, second] = plan.meals;
      const other = await auth.startGuest();
      expect(await move(first!, slotOf(second!), plan.proposalId, other.id)).toBe("stale");
      expect(await move(first!, slotOf(first!))).toBe("stale");
      expect(await move(first!, { date: addDays(MONDAY, 7), mealTime: "lunch" })).toBe("stale");
      expect(await proposals.removeMeal(userId, plan.proposalId, slotOf(first!), EARLY)).toBeNull();
      expect(await move(second!, slotOf(first!), (await current()).proposalId)).toBeNull();
      const next = await current();
      expect(next.meals.map((m) => m.date)).toEqual([plan.meals[0]!.date, plan.meals[2]!.date]);
      expect(next.notice).toMatchObject({ swapped: false });
    });

    it("accepts a day without an offer, and the review blocks it and has a replacement", async () => {
      const [first, , third] = plan.meals;
      const dish = first!.dishes[0]!;
      await without(dish.menuId, third!.date, async () => {
        expect(await move(first!, slotOf(third!))).toBeNull();
        const next = await current();
        expect(menus(next)).toEqual(menus(plan).reverse());
        // It keeps its own offer, so the review can tell the day it is really for
        expect(next.meals[2]!.dishes[0]).toMatchObject({ id: dish.id, pickupDate: first!.date });
        const review = check({}, next);
        expect(review.blocked).toBe(true);
        expect(review.groups.flatMap((g) => g.lines).filter((l) => l.problem).map((l) => [l.date, l.problem])).toEqual([[third!.date, "day"]]);

        const slot = slotOf(third!);
        const [other] = await proposals.findReplacements(FRESH, next, [slot], "ja", EARLY);
        expect(menus(next)).not.toContain(other!.dishes[0]!.menuId);
        expect(await proposals.replaceMeal(userId, FRESH, next.proposalId, slot, other!.dishes.map((d) => d.id), EARLY)).toBeNull();
        const fixed = await current();
        expect(await proposals.getNewestId(userId, plan.proposalId)).toBe(fixed.proposalId);
        expect(check({}, fixed).blocked).toBe(false);
        // The other moved meal stays where it was put
        expect(menus(fixed)[0]).toBe(menus(plan)[2]);
      });
    });

    it("still reports a price change and a dish that is gone after a move", async () => {
      const [first, second, third] = plan.meals;
      const kept = second!.dishes[0]!;
      await db()`update menus set price = price + 50 where id = ${kept.menuId}`;
      try {
        await move(first!, slotOf(third!));
        const next = await current();
        // The move itself costs nothing. The shop's change waits for the user to accept it
        expect(next.notice).toMatchObject({ movedFrom: slotOf(first!), priceDiff: 0 });
        expect(check({}, next)).toMatchObject({ changed: true, proposedTotal: plan.total, total: plan.total + 50 });
        const accepted = await proposals.repricePlan(userId, next.proposalId, EARLY);
        expect(check({}, (await proposals.getCurrentPlan(userId, accepted!, "ja"))!).changed).toBe(false);
      } finally {
        await db()`update menus set price = price - 50 where id = ${kept.menuId}`;
      }
    });

    it("keeps a stopped meal in the count, also when a meal moves to its day", async () => {
      const [first, second] = plan.meals;
      await db()`update offers set status = 'stopped' where id = ${second!.dishes[0]!.id}`;
      try {
        const [before] = await proposals.getPlans(userId, [plan.groupId], "ja");
        expect(before!.gone).toBe(1);
        expect(await move(first!, slotOf(second!))).toBeNull();
        const next = await current();
        expect(next.gone).toBe(1);
        expect(next.meals.map((m) => m.date)).toEqual([second!.date, plan.meals[2]!.date]);
        expect(menus(next)[0]).toBe(menus(plan)[0]);
        expect(check({}, next).changed).toBe(true);
      } finally {
        await db()`update offers set status = 'open'`;
      }
    });

    it("gets the right offer back when a meal returns to its day", async () => {
      const [first, , third] = plan.meals;
      await without(first!.dishes[0]!.menuId, third!.date, async () => {
        await move(first!, slotOf(third!));
        await move(third!, slotOf(first!), (await current()).proposalId);
        const back = await current();
        expect(back.meals.map((m) => m.dishes[0]!.id)).toEqual(plan.meals.map((m) => m.dishes[0]!.id));
        expect(check({}, back).blocked).toBe(false);
      });
    });
  });

  it("keeps the chosen plan when signing up with a new address", async () => {
    await auth.requestLogin(`${crypto.randomUUID()}@example.com`, plan.proposalId);
    expect((await auth.getUser())!.id).toBe(userId);
    expect(await proposals.getCurrentPlan(userId, plan.proposalId, "ja")).not.toBeNull();
  });

  it("moves only the chosen plan to a known member and keeps the member's preferences and suggestion", async () => {
    const guestSession = jar.get("session")!;
    jar.clear();
    const email = `${crypto.randomUUID()}@example.com`;
    await auth.requestLogin(email);
    const member = (await auth.getUser())!;
    const own = { ...PREFS, excludedAllergens: ["egg"] };
    await prefs.savePreferences(member.id, own);
    await chat.ensureWeeklySuggestion(member.id, own, EARLY);

    jar.set("session", guestSession);
    await chat.ensureWeeklySuggestion(userId, PREFS, EARLY);
    const suggestion = (await plansOf(userId)).find((p) => p.source === "suggestion")!;
    await auth.requestLogin(email, suggestion.proposalId);
    expect((await auth.getUser())!.id).toBe(member.id);

    const plans = await plansOf(member.id);
    expect(plans).toHaveLength(2);
    expect(plans.at(-1)).toMatchObject({ proposalId: suggestion.proposalId, source: "panel" });
    expect((await prefs.getPreferences(member.id))!.excludedAllergens).toEqual(["egg"]);
    expect((await plansOf(userId)).map((p) => p.proposalId)).toEqual([plan.proposalId]);
  });

  it("moves guest preferences to a member who has none, but never another person's plan", async () => {
    const guestSession = jar.get("session")!;
    await prefs.savePreferences(userId, { ...PREFS, excludedAllergens: ["shrimp"] });
    jar.clear();
    const email = `${crypto.randomUUID()}@example.com`;
    await auth.requestLogin(email);
    const member = (await auth.getUser())!;

    jar.clear();
    await auth.startGuest();
    await auth.requestLogin(email, plan.proposalId);
    expect(await proposals.getCurrentPlan(member.id, plan.proposalId, "ja")).toBeNull();
    expect(await prefs.getPreferences(member.id)).toBeNull();

    jar.set("session", guestSession);
    await auth.requestLogin(email, plan.proposalId);
    expect(await proposals.getCurrentPlan(member.id, plan.proposalId, "ja")).not.toBeNull();
    expect((await prefs.getPreferences(member.id))!.excludedAllergens).toEqual(["shrimp"]);
  });

  it("lets only members save an address, and only the owner read it", async () => {
    expect(await addresses.saveAddress(userId, ADDRESS)).toBe(false);
    await auth.requestLogin(`${crypto.randomUUID()}@example.com`);
    expect(await addresses.saveAddress(userId, ADDRESS)).toBe(true);
    expect(await addresses.saveAddress(userId, { ...ADDRESS, building: "見本ビル" })).toBe(true);
    expect(await addresses.getAddress(userId)).toEqual({ ...ADDRESS, building: "見本ビル" });
    expect(await addresses.getAddress((await auth.startGuest()).id)).toBeNull();
  });
});
