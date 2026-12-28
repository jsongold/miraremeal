import type { Effort, Method, NutritionGoal, PanelConditions, Priority, QuickWeek } from "./types";

/** The values to choose from. The i18n dictionaries hold their names */
export const GOALS: readonly NutritionGoal[] = ["balance", "protein", "salt", "kcal"];
export const PRIORITIES: readonly Priority[] = ["price", "quality", "ease"];
export const METHODS: readonly Method[] = ["pickup", "delivery"];
/** From the least effort */
export const EFFORTS: readonly Effort[] = ["none", "heat", "cook"];
/** Receiving methods in the search panel */
export const PANEL_METHODS = ["any", "pickup", "delivery"] as const;
/** One-tap kinds of week in Chat */
export const QUICK_WEEKS: readonly QuickWeek[] = ["busy", "save", "light"];

/** Changes only what the tap says. Everything else stays as in base */
export function applyWeek(base: PanelConditions, week: QuickWeek): PanelConditions {
  if (week === "save") return { ...base, priorities: ["price"] };
  if (week === "light") return { ...base, goal: "kcal" };
  return { ...base, priorities: ["ease"], maxEffort: base.maxEffort === "none" ? "none" : "heat" };
}
