import type { MealKind, NutritionGoal } from "./types";

export const GOAL_NAMES: Record<NutritionGoal, string> = {
  balance: "バランス",
  protein: "たんぱく質",
  salt: "塩分",
  kcal: "カロリー",
};

export const KIND_NAMES: Record<MealKind | "any", string> = {
  any: "おまかせ",
  meat: "肉",
  fish: "魚",
  vegetable: "野菜",
};

export function yen(amount: number): string {
  return `${amount.toLocaleString("ja-JP")}円`;
}
