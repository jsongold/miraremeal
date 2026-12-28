import { describe, expect, it } from "vitest";
import { draftFrom, parseConditions, registeredDraft, toConditions } from "@/app/chat/conditions";
import type { PanelSettings } from "@/lib/settings";
import type { PanelConditions, Preferences } from "@/lib/types";

const SETTINGS: PanelSettings = {
  fields: ["days", "budget"], moreFields: ["kind"], kinds: ["any", "fish"],
  budgets: { plan: { min: 2000, max: 10000, step: 500 }, items: { min: 200, max: 1200, step: 100 } },
};
const PREFS: Preferences = {
  areaId: "sample", lunchDays: [0, 1, 2, 3, 4], dinnerDays: [], weeklyBudget: 4800, maxEffort: "heat",
  priorities: ["price"], excludedAllergens: [], nutritionGoal: "salt", freshMethod: "delivery", suggestionsEnabled: false,
};
const registered = registeredDraft(PREFS, SETTINGS);
const valid = toConditions(registered);

describe("panel conditions", () => {
  it("starts from the preferences and fits the budget to the slider", () => {
    expect(registered).toMatchObject({
      budgets: { plan: 4500, items: 900 }, maxEffort: "heat", priorities: ["price"], goal: "salt", method: "any",
    });
  });

  it("reopens with the conditions of an earlier result and keeps the other budget", () => {
    const old: PanelConditions = { ...valid, mode: "items", budget: 850, method: "registered" };
    expect(draftFrom(old, registered, SETTINGS)).toMatchObject({
      mode: "items", budgets: { plan: 4500, items: 800 }, method: "any",
    });
  });

  it("rejects invalid conditions", () => {
    expect(parseConditions(valid, SETTINGS)).toEqual(valid);
    const wrong: Record<string, unknown>[] = [
      { budget: 4600 }, { budget: 10500 }, { budget: NaN }, { kind: "meat" }, { maxEffort: "all" },
      { method: "registered" }, { priorities: ["price", "price"] }, { priorities: ["speed"] }, { priorities: null },
      { lunchDays: [] }, { lunchDays: [7] }, { mode: "all" }, { goal: undefined },
    ];
    for (const change of wrong) expect(parseConditions({ ...valid, ...change }, SETTINGS), JSON.stringify(change)).toBeNull();
    expect(parseConditions({ ...valid, excludedAllergens: [], areaId: "x" }, SETTINGS)).toEqual(valid);
  });
});
