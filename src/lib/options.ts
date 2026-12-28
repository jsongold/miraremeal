import type { Effort, Method, NutritionGoal, Priority } from "./types";

/** The values to choose from. The i18n dictionaries hold their names */
export const GOALS: readonly NutritionGoal[] = ["balance", "protein", "salt", "kcal"];
export const PRIORITIES: readonly Priority[] = ["price", "quality", "ease"];
export const METHODS: readonly Method[] = ["pickup", "delivery"];
/** From the least effort */
export const EFFORTS: readonly Effort[] = ["none", "heat", "cook"];
/** Receiving methods in the search panel */
export const PANEL_METHODS = ["any", "pickup", "delivery"] as const;
