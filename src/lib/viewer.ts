import "server-only";
import { redirect } from "next/navigation";
import { getUser } from "./auth";
import { DEFAULT_LOCALE } from "./i18n/locales";
import { getPreferences, listAreas } from "./preferences";
import { needsRegistration } from "./registration";
import { getPreferenceSettings, getStrategies } from "./settings";
import type { Preferences } from "./types";

/** 商品を見る人。好みを答える前でも、最初の値で見られる。answered は、答えてあるか */
export async function getViewer(): Promise<{ userId: string | null; prefs: Preferences; answered: boolean }> {
  const user = await getUser();
  if (!user?.email && needsRegistration((await getStrategies()).registration, "open")) redirect("/login");
  const saved = user && (await getPreferences(user.id));
  if (saved) return { userId: user.id, prefs: saved, answered: true };
  const [{ initial }, [area]] = await Promise.all([getPreferenceSettings(), listAreas(DEFAULT_LOCALE)]);
  return { userId: user?.id ?? null, prefs: { ...initial, areaId: area?.id ?? "" }, answered: false };
}
