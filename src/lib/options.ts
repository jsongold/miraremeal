import type { Effort, Method, NutritionGoal, Priority } from "./types";

/** 選べる値の一覧。呼び名は、言語ごとに i18n の辞書が持つ */
export const GOALS: readonly NutritionGoal[] = ["balance", "protein", "salt", "kcal"];
export const PRIORITIES: readonly Priority[] = ["price", "quality", "ease"];
export const METHODS: readonly Method[] = ["pickup", "delivery"];
/** 手間の少ない順 */
export const EFFORTS: readonly Effort[] = ["none", "heat", "cook"];
/** 操作パネルの受け取り方 */
export const PANEL_METHODS = ["any", "pickup", "delivery"] as const;
