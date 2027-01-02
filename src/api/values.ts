import "server-only";
import { DEFAULT_LOCALE, type Locale, LOCALES } from "@/lib/i18n/locales";
import { isId } from "@/lib/ids";
import { invalid, Refused } from "./route";

// Checks of single values that come from outside. Each one throws if the value is wrong.

export const id = (value: unknown): string => { if (!isId(value)) throw invalid(); return value; };
export const yen = (value: unknown): number => { if (!Number.isSafeInteger(value) || Number(value) < 0) throw invalid(); return Number(value); };
/** The language of names. Anything else means the default one */
export const localeOf = (query: URLSearchParams): Locale => LOCALES.find((l) => l === query.get("locale")) ?? DEFAULT_LOCALE;

export const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
/** Text that somebody wrote. It cannot be empty */
export function text(value: unknown, max: number): string {
  if (typeof value !== "string" || value.trim() === "" || value.length > max) throw invalid();
  return value.trim();
}

/** Checks every item of a list before any is stored. check returns the fields that are wrong, or what to store */
export async function readItems<T extends object>(list: unknown, check: (item: Record<string, unknown>) => T | string[], max = 50): Promise<T[]> {
  if (!Array.isArray(list) || list.length === 0 || list.length > max || !list.every(isObject)) throw invalid();
  return list.map((value, item) => {
    const result = check(value);
    if (Array.isArray(result)) throw new Refused(400, "wrong", { item, fields: result });
    return result;
  });
}
