import type { NutritionGoal, SearchConditions } from "./types";

/** 選べる値の一覧。呼び名は、言語ごとに i18n の辞書が持つ */
export const GOALS: readonly NutritionGoal[] = ["balance", "protein", "salt", "kcal"];
export const KINDS: readonly SearchConditions["kind"][] = ["any", "meat", "fish", "vegetable"];
