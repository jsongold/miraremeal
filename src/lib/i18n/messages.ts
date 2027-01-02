import { en } from "./en";
import { ja, type Messages } from "./ja";
import type { Locale } from "./locales";

// To add a language, add it to locales.ts, write a file shaped like ja.ts, and list it here.
export const MESSAGES: Record<Locale, Messages> = { ja, en };
export type { Messages };
