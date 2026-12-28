import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { isLocale, LOCALE_COOKIE, type Locale, preferredLocale } from "./locales";
import { MESSAGES, type Messages } from "./messages";

/** 選んだ言語。まだ選んでいなければ、ブラウザの設定から決める */
export const getLocale = cache(async (): Promise<Locale> => {
  const chosen = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(chosen) ? chosen : preferredLocale((await headers()).get("accept-language"));
});

export async function getMessages(): Promise<Messages> {
  return MESSAGES[await getLocale()];
}
