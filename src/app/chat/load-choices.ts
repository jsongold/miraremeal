import "server-only";
import { amountsOf } from "@/lib/budget";
import { getLocale } from "@/lib/i18n/server";
import { listAllergens, listAreas, listEfforts } from "@/lib/preferences";
import { getPanelSettings } from "@/lib/settings";

/** What each preference can be set to */
export async function loadPreferenceChoices() {
  const locale = await getLocale();
  const [settings, areas, allergens, efforts] = await Promise.all([
    getPanelSettings(), listAreas(locale), listAllergens(locale), listEfforts(locale),
  ]);
  return { budgets: amountsOf(settings.budgets.plan), areas, allergens, efforts };
}

export type PreferenceChoices = Awaited<ReturnType<typeof loadPreferenceChoices>>;
