export { isId } from "@/lib/ids";
import { addDays } from "@/lib/dates";
import type { DateString } from "@/lib/types";

/** Reads "2027-01-04" from the URL or the browser. null if it is not a valid date */
export function parseDate(text: unknown): DateString | null {
  if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  return Number.isNaN(Date.parse(text)) || addDays(text, 0) !== text ? null : text;
}
