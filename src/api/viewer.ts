import "server-only";
import { startGuest } from "@/lib/auth";
import { amountsOf } from "@/lib/budget";
import { savePreferences } from "@/lib/preferences";
import { chatConditions, parseQuery, type SearchQuery } from "@/lib/search";
import { getPanelSettings, getSearchSettings } from "@/lib/settings";
import type { Preferences, User } from "@/lib/types";
import { loadViewer, type Viewer } from "@/lib/viewer";
import { Refused } from "./route";

/** Who is looking, with the preferences to use */
export async function viewerOf(user: User | null): Promise<Viewer> {
  const viewer = await loadViewer(user);
  if (!viewer) throw new Refused(401, "login");
  return viewer;
}

/** Someone who is about to store something. Starts a guest with the initial preferences if there is nobody yet */
export async function startedBy(user: User | null): Promise<{ userId: string; prefs: Preferences }> {
  const { prefs, answered } = await viewerOf(user);
  const { id: userId } = user ?? (await startGuest());
  if (!answered) await savePreferences(userId, prefs);
  return { userId, prefs };
}

/** The conditions of Search, as in its address */
export async function conditionsOf(params: URLSearchParams): Promise<SearchQuery> {
  const [settings, { budgets }] = await Promise.all([getSearchSettings(), getPanelSettings()]);
  return parseQuery(Object.fromEntries(params), settings, amountsOf(budgets.plan));
}

/** The ones that the picks of the app follow */
export const pickConditionsOf = async (params: URLSearchParams) => chatConditions(await conditionsOf(params));
