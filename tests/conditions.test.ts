import { describe, expect, it } from "vitest";
import { amountsOf, draftFrom, parseConditions, registeredDraft, toConditions } from "@/app/chat/conditions";
import { fromStored, mealBudgetOf, toStored } from "@/lib/budget";
import type { PanelSettings } from "@/lib/settings";
import type { PanelConditions, Preferences } from "@/lib/types";

const SETTINGS: PanelSettings = {
  fields: ["days", "budget"], moreFields: ["kind"], kinds: ["any", "fish"],
  budgets: { plan: { min: 400, max: 2000, step: 100 }, items: { min: 200, max: 1200, step: 100 } },
};
const PREFS: Preferences = {
  areaId: "sample", lunchDays: [0, 1, 2, 3, 4], dinnerDays: [], mealBudget: 950, maxEffort: "heat",
  priorities: ["price"], excludedAllergens: [], nutritionGoal: "salt", freshMethod: "delivery", suggestionsEnabled: false,
};
const registered = registeredDraft(PREFS, SETTINGS);
const valid = toConditions(registered);

describe("budget per meal", () => {
  const range = SETTINGS.budgets.plan;
  const days = { lunchDays: PREFS.lunchDays, dinnerDays: PREFS.dinnerDays };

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
});

describe("panel conditions", () => {
  it("starts from the preferences and fits the budget to the slider", () => {
    expect(registered).toMatchObject({
      budgets: { plan: 900, items: 900 }, maxEffort: "heat", priorities: ["price"], goal: "salt", method: "any",
    });
  });

  it("offers every amount in the range for the budget", () => {
    const amounts = amountsOf(SETTINGS.budgets.plan);
    expect([amounts.length, amounts[0], amounts[1], amounts.at(-1)]).toEqual([17, 400, 500, 2000]);
    expect(amountsOf({ min: 100, max: 350, step: 100 })).toEqual([100, 200, 300]);
  });

  it("reopens with the conditions of an earlier result and keeps the other budget", () => {
    const old: PanelConditions = { ...valid, mode: "items", budget: 850, method: "registered" };
    expect(draftFrom(old, registered, SETTINGS)).toMatchObject({
      mode: "items", budgets: { plan: 900, items: 800 }, method: "any",
    });
  });

  it("rejects invalid conditions", () => {
    expect(parseConditions(valid, SETTINGS)).toEqual(valid);
    const wrong: Record<string, unknown>[] = [
      { budget: 950 }, { budget: 2100 }, { budget: NaN }, { kind: "meat" }, { maxEffort: "all" },
      { method: "registered" }, { priorities: ["price", "price"] }, { priorities: ["speed"] }, { priorities: null },
      { lunchDays: [] }, { lunchDays: [7] }, { mode: "all" }, { goal: undefined },
    ];
    for (const change of wrong) expect(parseConditions({ ...valid, ...change }, SETTINGS), JSON.stringify(change)).toBeNull();
    expect(parseConditions({ ...valid, excludedAllergens: [], areaId: "x" }, SETTINGS)).toEqual(valid);
  });
});
