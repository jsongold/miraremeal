import { addDays } from "@/lib/dates";
import type { MealSlot } from "@/lib/types";

/** URL の "2027-01-04-lunch" を読む。日付としておかしければ null */
export function parseSlot(text: string): MealSlot | null {
  const [, date, mealTime] = /^(\d{4}-\d{2}-\d{2})-(lunch|dinner)$/.exec(text) ?? [];
  if (!date || Number.isNaN(Date.parse(date)) || addDays(date, 0) !== date) return null;
  return { date, mealTime: mealTime as MealSlot["mealTime"] };
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isId = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
