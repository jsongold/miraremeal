import type { Method, NutritionGoal, Priority, SearchConditions } from "./types";

/** 選べる値の一覧。呼び名は、言語ごとに i18n の辞書が持つ */
export const GOALS: readonly NutritionGoal[] = ["balance", "protein", "salt", "kcal"];
export const PRIORITIES: readonly Priority[] = ["price", "quality", "ease"];
export const METHODS: readonly Method[] = ["pickup", "delivery"];
export const KINDS: readonly SearchConditions["kind"][] = ["any", "meat", "fish", "vegetable"];
