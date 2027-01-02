import { addDays } from "./dates";
import type { DateString } from "./types";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isId = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

/** Reads "2027-01-04" from an address or a request. null if it is not a valid date */
export function parseDate(text: unknown): DateString | null {
  if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  return Number.isNaN(Date.parse(text)) || addDays(text, 0) !== text ? null : text;
}
