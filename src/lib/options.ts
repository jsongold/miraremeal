import type { Effort, FoodType, Method, NutritionGoal, Priority } from "./types";

/** The values to choose from. The i18n dictionaries hold their names */
export const GOALS: readonly NutritionGoal[] = ["balance", "protein", "salt", "kcal"];
export const PRIORITIES: readonly Priority[] = ["price", "quality", "ease"];
export const METHODS: readonly Method[] = ["pickup", "delivery"];
/** From the least effort */
export const EFFORTS: readonly Effort[] = ["none", "heat", "cook"];
/** Types of food to choose from */
export const FOOD_TYPES: readonly FoodType[] = ["meat", "fish", "vegetable", "japanese", "western"];
/** Receiving methods to search with */
export const PANEL_METHODS = ["any", "pickup", "delivery"] as const;
/** Most servings of one dish in an order, one for each lunch and dinner of a week. saved_items has the same limit */
export const MAX_SERVINGS = 14;
