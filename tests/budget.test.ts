import { describe, expect, it } from "vitest";
import { amountsOf, fromStored, mealBudgetOf, toStored } from "@/lib/budget";
import type { PanelConditions, Weekday } from "@/lib/types";

const range = { min: 400, max: 2000, step: 100 };
const days: Record<"lunchDays" | "dinnerDays", Weekday[]> = { lunchDays: [0, 1, 2, 3, 4], dinnerDays: [] };
const valid: PanelConditions = {
  mode: "plan", ...days, budget: 900, kinds: [], goal: "salt", maxEffort: "heat", priorities: ["price"], method: "any",
};

describe("budget per meal", () => {
  it("comes from a weekly budget rounded up, within the range of the picker", () => {
    expect([4500, 4600, 500, 90000].map((weekly) => mealBudgetOf(weekly, days, range))).toEqual([900, 1000, 400, 2000]);
    expect(mealBudgetOf(1500, { lunchDays: [], dinnerDays: [] }, range)).toBe(1500);
  });

  it("is stored with the weekly amount that older code reads, and never mistakes that amount for a meal", () => {
    const stored = toStored({ ...valid, budget: 900 });
    expect(stored).toMatchObject({ budget: 4500, mealBudget: 900 });
    expect(fromStored(stored, range)).toEqual({ ...valid, budget: 900 });
    expect(fromStored({ ...valid, budget: 4600 }, range)).toEqual({ ...valid, budget: 1000 });
    const items = { ...valid, mode: "items" as const, budget: 850 };
    expect(fromStored(toStored(items), range)).toEqual(items);
  });

  it("reads the single type of food in older rows, and still stores it for older code", () => {
    const old = { ...valid, kinds: undefined, mealBudget: 900 };
    const kindsOf = (kind: "fish" | "any") => fromStored({ ...old, kind }, range).kinds;
    expect([kindsOf("fish"), kindsOf("any")]).toEqual([["fish"], []]);
    expect(toStored({ ...valid, kinds: ["fish"] }).kind).toBe("fish");
    const two = toStored({ ...valid, kinds: ["fish", "western"] });
    expect(two.kind).toBe("any");
    expect(fromStored(two, range).kinds).toEqual(["fish", "western"]);
  });

  it("offers every amount in the range", () => {
    const amounts = amountsOf(range);
    expect([amounts.length, amounts[0], amounts[1], amounts.at(-1)]).toEqual([17, 400, 500, 2000]);
    expect(amountsOf({ min: 100, max: 350, step: 100 })).toEqual([100, 200, 300]);
  });
});
