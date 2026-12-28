import "server-only";
import { getLocale } from "@/lib/i18n/server";
import { listAllergens, listAreas, listEfforts } from "@/lib/preferences";
import { getPreferenceSettings } from "@/lib/settings";
import type { Preferences } from "@/lib/types";

/** Choices for the preference questions, and the initial values */
export async function loadPreferenceChoices() {
  const locale = await getLocale();
  const [settings, areas, allergens, efforts] = await Promise.all([
    getPreferenceSettings(), listAreas(locale), listAllergens(locale), listEfforts(locale),
  ]);
  const initial: Preferences = { ...settings.initial, areaId: areas[0]?.id ?? "" };
  return { initial, choices: { budgets: settings.budgets, areas, allergens, efforts } };
}

export type PreferenceChoices = Awaited<ReturnType<typeof loadPreferenceChoices>>["choices"];
