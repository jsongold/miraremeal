"use server";

import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { WEEKDAYS } from "@/lib/dates";
import { GOAL_NAMES } from "@/lib/labels";
import { listAllergens, listAreas, savePreferences } from "@/lib/preferences";
import type { NutritionGoal, Weekday } from "@/lib/types";
import { BUDGETS } from "./budgets";

export type PreferencesError = { field: "days" | "other"; message: string } | null;

/** 選べる値の中から、送られた値と同じものを返す。選べない値が混ざっていれば null */
function pick<T extends string | number>(sent: FormDataEntryValue[], allowed: readonly T[]): T[] | null {
  const picked = allowed.filter((value) => sent.includes(String(value)));
  return picked.length === new Set(sent).size ? picked : null;
}

export async function submitPreferences(_: PreferencesError, form: FormData): Promise<PreferencesError> {
  const user = await getUser();
  if (!user) redirect("/login");

  const [areas, allergens] = await Promise.all([listAreas(), listAllergens()]);
  const weekdays = WEEKDAYS.map((_, day) => day as Weekday);
  const lunchDays = pick(form.getAll("lunchDays"), weekdays);
  const dinnerDays = pick(form.getAll("dinnerDays"), weekdays);
  const excludedAllergens = pick(form.getAll("allergens"), allergens.map(({ id }) => id));
  const budget = pick(form.getAll("budget"), BUDGETS);
  const goal = pick(form.getAll("goal"), Object.keys(GOAL_NAMES) as NutritionGoal[]);
  const area = pick(form.getAll("area"), areas.map(({ id }) => id));

  if (
    !lunchDays || !dinnerDays || !excludedAllergens ||
    budget?.length !== 1 || goal?.length !== 1 || area?.length !== 1
  ) {
    return { field: "other", message: "保存できない項目がありました。ページを読み込み直して、もう一度選んでください。" };
  }
  if (lunchDays.length + dinnerDays.length === 0) {
    return { field: "days", message: "食べる日を、昼か夜から1日以上選んでください。" };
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
