export { isId } from "@/lib/ids";
import { addDays } from "@/lib/dates";
import type { MealSlot } from "@/lib/types";

/** Reads "2027-01-04-lunch" from the URL. null if the date is not valid */
export function parseSlot(text: string): MealSlot | null {
  const [, date, mealTime] = /^(\d{4}-\d{2}-\d{2})-(lunch|dinner)$/.exec(text) ?? [];
  if (!date || Number.isNaN(Date.parse(date)) || addDays(date, 0) !== date) return null;
  return { date, mealTime: mealTime as MealSlot["mealTime"] };
}
