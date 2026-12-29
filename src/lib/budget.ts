import type { BudgetRange } from "./settings";
import type { FoodType, PanelConditions, Weekday } from "./types";

// The budget is the highest price of one meal. Rows written before that, or by older code, hold a weekly budget.

/** Days are stored as they were when lunch and dinner were apart. Now all of them are lunch days, and older rows can have both */
export type StoredDays = { lunchDays: Weekday[]; dinnerDays: Weekday[] };
export const daysOf = ({ lunchDays, dinnerDays }: StoredDays): Weekday[] => [...new Set([...lunchDays, ...dinnerDays])].sort((a, b) => a - b);
export const mealsIn = ({ lunchDays, dinnerDays }: StoredDays) => lunchDays.length + dinnerDays.length;

/**
 * How conditions are stored. budget is the weekly amount older code expects, and mealBudget the price of one meal.
 * kind is the single type of food in older rows. Older code still reads it, method and freshMethod.
 */
export type Stored<T extends PanelConditions> = Omit<T, "kinds" | "days"> & StoredDays & { mealBudget?: number; kinds?: FoodType[]; kind?: FoodType | "any" };

/** The price of one meal for a weekly budget, rounded up to an amount the picker has */
export function mealBudgetOf(weekly: number, days: StoredDays, { min, max, step }: BudgetRange): number {
  const each = weekly / Math.max(1, mealsIn(days));
  return Math.min(max, Math.max(min, Math.ceil(each / step) * step));
}

/** An item search already has a price per item, so only plans differ */
export const toStored = <T extends PanelConditions>({ days, ...conditions }: T): Stored<T> => {
  const stored = { ...conditions, lunchDays: days, dinnerDays: [], kind: conditions.kinds.length === 1 ? conditions.kinds[0]! : "any" as const, method: "any", freshMethod: "pickup" };
  return (conditions.mode === "items" ? stored
    : { ...stored, budget: conditions.budget * days.length, mealBudget: conditions.budget }) as unknown as Stored<T>;
};

export function fromStored<T extends PanelConditions>(stored: Stored<T>, range: BudgetRange): T {
  const { mealBudget, kind = "any", kinds = kind === "any" ? [] : [kind], ...rest } = stored;
  const conditions = { ...rest, kinds, days: daysOf(stored) } as unknown as T;
  if (conditions.mode === "items") return conditions;
  return { ...conditions, budget: mealBudget ?? mealBudgetOf(conditions.budget, stored, range) };
}

/** Every amount in the range */
export const amountsOf = ({ min, max, step }: BudgetRange): number[] =>
  Array.from({ length: Math.floor((max - min) / step) + 1 }, (_, i) => min + i * step);
