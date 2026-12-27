import { en } from "./en";
import { ja, type Messages } from "./ja";
import type { Locale } from "./locales";

// 言語を足すときは、locales.ts に加え、ja.ts と同じ形のファイルを作って、ここに並べる。
export const MESSAGES: Record<Locale, Messages> = { ja, en };
export type { Messages };
