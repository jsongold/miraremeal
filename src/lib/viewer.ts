import "server-only";
import { redirect } from "next/navigation";
import { getUser } from "./auth";
import { daysOf } from "./budget";
import { DEFAULT_LOCALE } from "./i18n/locales";
import { getPreferences, listAreas } from "./preferences";
import { needsRegistration } from "./registration";
import { getPreferenceSettings, getStrategies } from "./settings";
import type { Preferences } from "./types";

/** Someone looking at items. Initial values are used until preferences are stored. answered tells which */
export async function getViewer(): Promise<{ userId: string | null; prefs: Preferences; answered: boolean }> {
  const user = await getUser();
  if (!user?.email && needsRegistration((await getStrategies()).registration, "open")) redirect("/login");
  const saved = user && (await getPreferences(user.id));
  if (saved) return { userId: user.id, prefs: saved, answered: true };
  const [{ initial }, [area]] = await Promise.all([getPreferenceSettings(), listAreas(DEFAULT_LOCALE)]);
  return { userId: user?.id ?? null, prefs: { ...initial, days: daysOf(initial), receive: [], areaId: area?.id ?? "" }, answered: false };
}
