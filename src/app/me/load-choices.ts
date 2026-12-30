import "server-only";
import { amountsOf } from "@/lib/budget";
import { getLocale } from "@/lib/i18n/server";
import { listAreas, listEfforts } from "@/lib/preferences";
import { getPanelSettings } from "@/lib/settings";

/** What each preference can be set to */
export async function loadPreferenceChoices() {
  const locale = await getLocale();
  const [settings, areas, efforts] = await Promise.all([
    getPanelSettings(), listAreas(locale), listEfforts(locale),
  ]);
  return { budgets: amountsOf(settings.budgets.plan), areas, efforts };
}

export type PreferenceChoices = Awaited<ReturnType<typeof loadPreferenceChoices>>;
