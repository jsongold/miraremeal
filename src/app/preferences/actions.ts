"use server";

import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { getLocale } from "@/lib/i18n/server";
import { GOALS } from "@/lib/options";
import { listAllergens, listAreas, savePreferences } from "@/lib/preferences";
import { BUDGETS } from "./budgets";

export type PreferencesError = "noDays" | "invalid" | null;

/** 選べる値の中から、送られた値と同じものを返す。選べない値が混ざっていれば null */
function pick<T extends string | number>(sent: FormDataEntryValue[], allowed: readonly T[]): T[] | null {
  const picked = allowed.filter((value) => sent.includes(String(value)));
  return picked.length === new Set(sent).size ? picked : null;
}

export async function submitPreferences(_: PreferencesError, form: FormData): Promise<PreferencesError> {
  const user = await getUser();
  if (!user) redirect("/login");

  const locale = await getLocale();
  const [areas, allergens] = await Promise.all([listAreas(locale), listAllergens(locale)]);
  const weekdays = [0, 1, 2, 3, 4, 5, 6] as const;
  const lunchDays = pick(form.getAll("lunchDays"), weekdays);
  const dinnerDays = pick(form.getAll("dinnerDays"), weekdays);
  const excludedAllergens = pick(form.getAll("allergens"), allergens.map(({ id }) => id));
  const budget = pick(form.getAll("budget"), BUDGETS);
  const goal = pick(form.getAll("goal"), GOALS);
  const area = pick(form.getAll("area"), areas.map(({ id }) => id));

  if (
    !lunchDays || !dinnerDays || !excludedAllergens ||
    budget?.length !== 1 || goal?.length !== 1 || area?.length !== 1
  ) {
    return "invalid";
  }
  if (lunchDays.length + dinnerDays.length === 0) {
    return "noDays";
  }

  await savePreferences(user.id, {
    areaId: area[0]!,
    lunchDays,
    dinnerDays,
    weeklyBudget: budget[0]!,
    excludedAllergens,
    nutritionGoal: goal[0]!,
    suggestionsEnabled: form.get("suggestionsEnabled") === "on",
  });
  redirect("/chat");
}
