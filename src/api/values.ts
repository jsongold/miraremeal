import "server-only";
import { DEFAULT_LOCALE, type Locale, LOCALES } from "@/lib/i18n/locales";
import { isId } from "@/lib/ids";
import { invalid } from "./route";

// Checks of single values that come from outside. Each one throws if the value is wrong.

export const id = (value: unknown): string => { if (!isId(value)) throw invalid(); return value; };
export const yen = (value: unknown): number => { if (!Number.isSafeInteger(value) || Number(value) < 0) throw invalid(); return Number(value); };
/** The language of names. Anything else means the default one */
export const localeOf = (query: URLSearchParams): Locale => LOCALES.find((l) => l === query.get("locale")) ?? DEFAULT_LOCALE;
