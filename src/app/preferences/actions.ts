"use server";

import { redirect } from "next/navigation";
import { getUser, startGuest } from "@/lib/auth";
import { searchByPanel, weeklyConditions } from "@/lib/chat";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { GOALS, METHODS, PRIORITIES } from "@/lib/options";
import { getPreferences, listAllergens, listAreas, listEfforts, savePreferences } from "@/lib/preferences";
import { needsRegistration } from "@/lib/registration";
import { getPreferenceSettings, getStrategies } from "@/lib/settings";
import type { Preferences } from "@/lib/types";

export type PreferencesError = "noDays" | "invalid" | null;

/** 選べる値の中から、送られた値と同じものを返す。選べない値が混ざっていれば null */
function pick<T extends string | number>(sent: FormDataEntryValue[], allowed: readonly T[]): T[] | null {
  const picked = allowed.filter((value) => sent.includes(String(value)));
  return picked.length === new Set(sent).size ? picked : null;
}

export async function submitPreferences(_: PreferencesError, form: FormData): Promise<PreferencesError> {
  const user = await getUser();
  if (!user?.email && needsRegistration((await getStrategies()).registration, "open")) redirect("/login");

  const [{ budgets }, areas, allergens, efforts] = await Promise.all([
    getPreferenceSettings(), listAreas(DEFAULT_LOCALE), listAllergens(DEFAULT_LOCALE), listEfforts(DEFAULT_LOCALE),
  ]);
  const weekdays = [0, 1, 2, 3, 4, 5, 6] as const;
  const lunchDays = pick(form.getAll("lunchDays"), weekdays);
  const dinnerDays = pick(form.getAll("dinnerDays"), weekdays);
  const excludedAllergens = pick(form.getAll("allergens"), allergens.map(({ id }) => id));
  const budget = pick(form.getAll("budget"), budgets);
  const goal = pick(form.getAll("goal"), GOALS);
  const maxEffort = pick(form.getAll("maxEffort"), efforts.map(({ id }) => id));
  const priorities = pick(form.getAll("priorities"), PRIORITIES);
  const freshMethod = pick(form.getAll("freshMethod"), METHODS);
  const area = pick(form.getAll("area"), areas.map(({ id }) => id));

  if (
    !lunchDays || !dinnerDays || !excludedAllergens || !priorities ||
    maxEffort?.length !== 1 || freshMethod?.length !== 1 || budget?.length !== 1 || goal?.length !== 1 || area?.length !== 1
  ) {
    return "invalid";
  }
  if (lunchDays.length + dinnerDays.length === 0) {
    return "noDays";
  }

  const prefs: Preferences = {
    areaId: area[0]!,
    lunchDays,
    dinnerDays,
    weeklyBudget: budget[0]!,
    maxEffort: maxEffort[0]!,
    priorities,
    excludedAllergens,
    nutritionGoal: goal[0]!,
    freshMethod: freshMethod[0]!,
    suggestionsEnabled: form.get("suggestionsEnabled") === "on",
  };
  const { id: userId } = user ?? (await startGuest());
  const first = !(await getPreferences(userId));
  await savePreferences(userId, prefs);
  // 毎週のおすすめを希望しなかった人にも、今押したボタンの分だけは献立を組む
  if (first && !prefs.suggestionsEnabled) await searchByPanel(userId, prefs, weeklyConditions(prefs));
  redirect(first ? "/chat" : "/me");
}
