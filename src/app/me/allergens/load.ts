import "server-only";
import { getLocale } from "@/lib/i18n/server";
import { getTaps, listAllergens } from "@/lib/preferences";
import { getViewer } from "@/lib/viewer";

/** The allergens to choose from, and the answer so far. answered tells "nothing to leave out" from never asked */
export async function loadAllergens() {
  const [{ userId, prefs, answered: stored }, allergens] = await Promise.all([getViewer(), getLocale().then(listAllergens)]);
  const answered = userId !== null && stored && (await getTaps(userId)).allergensAnswered;
  return { allergens, excluded: prefs.excludedAllergens, answered };
}

/** Names of the excluded allergens, or null if never answered */
export async function loadExcludedNames(): Promise<string[] | null> {
  const { allergens, excluded, answered } = await loadAllergens();
  return answered ? allergens.filter(({ id }) => excluded.includes(id)).map(({ name }) => name) : null;
}
