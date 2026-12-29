import type { BudgetRange } from "./settings";
import type { FoodType, MealTime, PanelConditions, Weekday } from "./types";

// The budget is the highest price of one meal. Rows written before that, or by older code, hold a weekly budget.

type Days = Record<`${MealTime}Days`, Weekday[]>;
/**
 * How conditions are stored. budget is the weekly amount older code expects, and mealBudget the price of one meal.
 * kind is the single type of food in older rows. Older code still reads it, method and freshMethod.
 */
export type Stored<T extends PanelConditions> = Omit<T, "kinds"> & { mealBudget?: number; kinds?: FoodType[]; kind?: FoodType | "any" };

export const mealsIn = ({ lunchDays, dinnerDays }: Days) => lunchDays.length + dinnerDays.length;

/** The price of one meal for a weekly budget, rounded up to an amount the picker has */
export function mealBudgetOf(weekly: number, days: Days, { min, max, step }: BudgetRange): number {
  const each = weekly / Math.max(1, mealsIn(days));
  return Math.min(max, Math.max(min, Math.ceil(each / step) * step));
}

/** An item search already has a price per item, so only plans differ */
export const toStored = <T extends PanelConditions>(conditions: T): Stored<T> => {
  const stored = { ...conditions, kind: conditions.kinds.length === 1 ? conditions.kinds[0]! : "any" as const, method: "any", freshMethod: "pickup" };
  return conditions.mode === "items" ? stored
    : { ...stored, budget: conditions.budget * mealsIn(conditions), mealBudget: conditions.budget };
};

export function fromStored<T extends PanelConditions>(stored: Stored<T>, range: BudgetRange): T {
  const { mealBudget, kind = "any", kinds = kind === "any" ? [] : [kind], ...rest } = stored;
  const conditions = { ...rest, kinds } as unknown as T;
  if (conditions.mode === "items") return conditions;
  return { ...conditions, budget: mealBudget ?? mealBudgetOf(conditions.budget, conditions, range) };
}

/** Every amount in the range */
export const amountsOf = ({ min, max, step }: BudgetRange): number[] =>
  Array.from({ length: Math.floor((max - min) / step) + 1 }, (_, i) => min + i * step);
