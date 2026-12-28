import { describe, expect, it } from "vitest";
import { parsePreferences } from "@/app/chat/parse-preferences";
import { NO_CONDITIONS, parseQuery, queryFrom, queryString, searchDates, searchOffers, type SearchSettings } from "@/lib/search";
import type { Offer, PanelConditions, Preferences } from "@/lib/types";

const SETTINGS: SearchSettings = {
  days: 3, prices: [300, 500], minutes: [0, 5], kcals: [300], proteins: [20], salts: [1],
};
const TODAY = "2027-01-03";
const DATES = searchDates(TODAY, SETTINGS);

function offer(id: string, over: Partial<Offer> = {}): Offer {
  const pickupStart = new Date("2027-01-04T11:00:00+09:00");
  return {
    id, menuId: id, name: id, kind: "meat", cuisine: null, level: 4, role: "set", method: "pickup", homeMinutes: 0,
    needsCooking: false, cookingSteps: [], storageId: "chilled", remaining: 1, shippingFee: 0, price: 800, image: null,
    kcal: 500, protein: 20, fat: 10, carbs: 60, salt: 2, allergens: [], providerId: "p", providerName: "まるやま食堂",
    pickupDate: "2027-01-04", mealTime: "lunch", pickupStart, pickupEnd: pickupStart,
    consumeBy: new Date("2027-01-04T16:00:00+09:00"), orderDeadline: pickupStart, ...over,
  };
}
const delivered = (id: string, over: Partial<Offer> = {}) => offer(id, {
  level: 2, role: "main", method: "delivery", homeMinutes: 5, price: 400, pickupDate: "2027-01-03", mealTime: "dinner",
  pickupStart: new Date("2027-01-03T18:00:00+09:00"), consumeBy: new Date("2027-01-05T18:00:00+09:00"), ...over,
});
const ids = (over: Partial<typeof NO_CONDITIONS>, offers: Offer[]) =>
  searchOffers({ ...NO_CONDITIONS, ...over }, offers, DATES).map((o) => o.id);

describe("Search", () => {
  it("reads and writes conditions in the URL and ignores invalid values", () => {
    const query = parseQuery({ text: " さば ", level: "2", date: "2027-01-05", price: "300", sort: "price" }, SETTINGS, TODAY);
    expect(query).toEqual({ ...NO_CONDITIONS, text: "さば", level: 2, date: "2027-01-05", price: 300, sort: "price" });
    expect(parseQuery(Object.fromEntries(new URLSearchParams(queryString(query))), SETTINGS, TODAY)).toEqual(query);
    expect(parseQuery({ level: "9", date: "2027-02-01", price: "301", sort: "x", meal: ["lunch"] }, SETTINGS, TODAY))
      .toEqual(NO_CONDITIONS);
    expect(queryString(NO_CONDITIONS)).toBe("");
  });

  it("carries over only the Chat conditions that Search has, and never goes over the budget", () => {
    const conditions: PanelConditions = {
      mode: "items", lunchDays: [0], dinnerDays: [], budget: 400, kind: "fish", goal: "salt", maxEffort: "heat",
      priorities: ["price"], method: "pickup",
    };
    const query = queryFrom(conditions, SETTINGS);
    expect(queryString(query)).toBe("?meal=lunch&effort=heat&method=pickup&price=300&sort=salt");
    expect(parseQuery(Object.fromEntries(new URLSearchParams(queryString(query))), SETTINGS, TODAY)).toEqual(query);
    expect(queryFrom({ ...conditions, budget: 200 }, SETTINGS).price).toBeNull();
    // A weekly budget says nothing about one item
    const plan = { ...conditions, mode: "plan", budget: 4500, dinnerDays: [1], goal: "balance", maxEffort: "cook", method: "any" } as const;
    expect(queryFrom({ ...plan, dinnerDays: [1] }, SETTINGS)).toEqual({ ...NO_CONDITIONS, sort: "price" });
  });

  it("searches dish and shop names, ignoring width and case", () => {
    const offers = [offer("Soba"), offer("カレー", { providerName: "北町キッチン" })];
    expect(ids({ text: "ｓｏｂａ" }, offers)).toEqual(["Soba"]);
    expect(ids({ text: "北町 カレー" }, offers)).toEqual(["カレー"]);
  });

  it("lists only items that can be eaten on the chosen day", () => {
    const offers = [offer("bento"), delivered("fish")];
    expect(ids({ date: "2027-01-04", meal: "lunch" }, offers)).toEqual(["bento", "fish"]);
    expect(ids({ date: "2027-01-04", meal: "dinner" }, offers)).toEqual(["fish"]);
    expect(ids({ date: "2027-01-06" }, offers)).toEqual([]);
  });

  it("filters by upper and lower limits and keeps the earliest of each dish", () => {
    const later = delivered("later", { menuId: "fish", pickupDate: "2027-01-04", pickupStart: new Date("2027-01-04T18:00:00+09:00") });
    const offers = [later, delivered("fish"), delivered("light", { protein: 8, salt: 0.5, price: 200 }), offer("bento")];
    expect(ids({}, offers)).toEqual(["bento", "light", "fish"]);
    expect(ids({ price: 300 }, offers)).toEqual(["light"]);
    expect(ids({ protein: 20, minutes: 0 }, offers)).toEqual(["bento"]);
    expect(ids({ salt: 1 }, offers)).toEqual(["light"]);
    expect(ids({ sort: "price" }, offers)).toEqual(["light", "fish", "bento"]);
  });
});

describe("checking preferences", () => {
  const PREFS: Preferences = {
    areaId: "sample", lunchDays: [0, 1], dinnerDays: [], weeklyBudget: 6000, maxEffort: "heat", priorities: [],
    excludedAllergens: ["egg"], nutritionGoal: "balance", freshMethod: "pickup", suggestionsEnabled: false,
  };
  const allowed = { budgets: [6000], areaIds: ["sample"], allergenIds: ["egg", "milk"], efforts: ["none", "heat"] as const };
  const parse = (over: object) => parsePreferences({ ...PREFS, ...over }, { ...allowed, efforts: [...allowed.efforts] });

  it("accepts only values that can be chosen", () => {
    expect(parse({})).toEqual(PREFS);
    expect(parse({ lunchDays: [1, 0, 1] })).toEqual(PREFS);
    expect(parse({ lunchDays: [] })).toBe("noDays");
    for (const wrong of [
      { excludedAllergens: ["unknown"] }, { excludedAllergens: null }, { weeklyBudget: 1 }, { weeklyBudget: "6000" },
      { suggestionsEnabled: "on" }, { maxEffort: "cook" }, { areaId: undefined },
    ]) expect(parse(wrong)).toBe("invalid");
  });
});
