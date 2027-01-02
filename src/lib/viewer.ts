import "server-only";
import { redirect } from "next/navigation";
import { getUser } from "./auth";
import { daysOf } from "./budget";
import { DEFAULT_LOCALE } from "./i18n/locales";
import { getPreferences, listAreas } from "./preferences";
import { needsRegistration } from "./registration";
import { getPreferenceSettings, getStrategies } from "./settings";
import type { Preferences, User } from "./types";

export type Viewer = { userId: string | null; prefs: Preferences; answered: boolean };

/** Someone looking at items. Initial values are used until preferences are stored. answered tells which. null if they must sign up first */
export async function loadViewer(user: User | null): Promise<Viewer | null> {
  if (!user?.email && needsRegistration((await getStrategies()).registration, "open")) return null;
  const saved = user && (await getPreferences(user.id));
  if (saved) return { userId: user.id, prefs: saved, answered: true };
  const [{ initial }, [area]] = await Promise.all([getPreferenceSettings(), listAreas(DEFAULT_LOCALE)]);
  return { userId: user?.id ?? null, prefs: { ...initial, days: daysOf(initial), receive: [], areaId: area?.id ?? "" }, answered: false };
}

/** The same for a page that does not ask the API yet */
export const getViewer = async (): Promise<Viewer> => (await loadViewer(await getUser())) ?? redirect("/login");
