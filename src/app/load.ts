import "server-only";
import { cache } from "react";
import { read } from "@/api/page";
import { getLocale } from "@/lib/i18n/server";

/** The parts of an address that the API understands */
export const queryOf = (params: Record<string, unknown>): Record<string, string> =>
  Object.fromEntries(Object.entries(params).filter((entry): entry is [string, string] => typeof entry[1] === "string"));

// What several parts of one screen ask the API for. Asked once for each request.

export const getMe = cache(() => read("GET /me"));
export const getStatus = cache(() => read("GET /status"));
export const getChoices = cache(async () => read("GET /choices", { query: { locale: await getLocale() } }));

/** Names of the allergens to leave out, or null if never answered */
export async function getExcludedNames(): Promise<string[] | null> {
  const [{ prefs, allergensAnswered }, { allergens }] = await Promise.all([getMe(), getChoices()]);
  return allergensAnswered ? allergens.filter(({ id }) => prefs.excludedAllergens.includes(id)).map(({ name }) => name) : null;
}
