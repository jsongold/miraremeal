import { GOALS, METHODS, PRIORITIES } from "@/lib/options";
import type { Preferences } from "@/lib/types";

export type PreferencesError = "noDays" | "invalid";

type Allowed = { budgets: number[]; areaIds: string[]; allergenIds: string[]; efforts: Preferences["maxEffort"][] };

/** If every value can be chosen, returns them without duplicates in a fixed order, or else null */
function pickAll<T>(sent: unknown, allowed: readonly T[]): T[] | null {
  if (!Array.isArray(sent) || !sent.every((value) => allowed.includes(value))) return null;
  return allowed.filter((value) => sent.includes(value));
}

/** Checks the preferences sent from the browser */
export function parsePreferences(
  input: Partial<Record<keyof Preferences, unknown>>, allowed: Allowed,
): Preferences | PreferencesError {
  const weekdays = [0, 1, 2, 3, 4, 5, 6] as const;
  const one = <T,>(sent: unknown, from: readonly T[]) => from.find((value) => value === sent);
  const lunchDays = pickAll(input.lunchDays, weekdays);
  const dinnerDays = pickAll(input.dinnerDays, weekdays);
  const excludedAllergens = pickAll(input.excludedAllergens, allowed.allergenIds);
  const priorities = pickAll(input.priorities, PRIORITIES);
  const areaId = one(input.areaId, allowed.areaIds);
  const mealBudget = one(input.mealBudget, allowed.budgets);
  const maxEffort = one(input.maxEffort, allowed.efforts);
  const nutritionGoal = one(input.nutritionGoal, GOALS);
  const freshMethod = one(input.freshMethod, METHODS);
  const { suggestionsEnabled } = input;
  if (
    !lunchDays || !dinnerDays || !excludedAllergens || !priorities || areaId === undefined ||
    mealBudget === undefined || !maxEffort || !nutritionGoal || !freshMethod || typeof suggestionsEnabled !== "boolean"
  ) return "invalid";
  if (lunchDays.length + dinnerDays.length === 0) return "noDays";
  return {
    areaId, lunchDays, dinnerDays, mealBudget, maxEffort, priorities, excludedAllergens, nutritionGoal, freshMethod,
    suggestionsEnabled,
  };
}
