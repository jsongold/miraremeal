import "server-only";
import { cache } from "react";
import { daysOf, mealBudgetOf, mealsIn, type StoredDays } from "./budget";
import { db } from "./db";
import type { Locale } from "./i18n/locales";
import { getPanelSettings } from "./settings";
import type { Allergen, Area, Effort, EffortOption, Preferences, Taps } from "./types";

export async function getPreferences(userId: string): Promise<Preferences | null> {
  const [row] = await db()<(Omit<Preferences, "days"> & StoredDays & { weeklyBudget: number })[]>`
    select area_id, lunch_days, dinner_days, weekly_budget, meal_budget, max_effort, priorities,
      excluded_allergens, nutrition_goal, suggestions_enabled,
      coalesce(taps -> 'receive', '[]') as receive
    from preferences where user_id = ${userId}`;
  if (!row) return null;
  const { weeklyBudget, mealBudget, lunchDays, dinnerDays, ...prefs } = row;
  const stored = { lunchDays, dinnerDays };
  // Older code changes only the weekly budget, or the days without it
  const current = mealBudget !== null && mealBudget * mealsIn(stored) === weeklyBudget;
  return { ...prefs, days: daysOf(stored), mealBudget: current ? mealBudget : mealBudgetOf(weeklyBudget, stored, (await getPanelSettings()).budgets.plan) };
}

export async function savePreferences(userId: string, p: Preferences): Promise<void> {
  await db()`
    insert into preferences (user_id, area_id, lunch_days, dinner_days, weekly_budget, meal_budget,
      max_effort, priorities, excluded_allergens, nutrition_goal, suggestions_enabled, taps)
    values (${userId}, ${p.areaId}, ${p.days}, '{}', ${p.mealBudget * p.days.length}, ${p.mealBudget},
      ${p.maxEffort}, ${p.priorities}, ${p.excludedAllergens}, ${p.nutritionGoal},
      ${p.suggestionsEnabled}, ${db().json({ receive: p.receive })})
    on conflict (user_id) do update set
      area_id = excluded.area_id, lunch_days = excluded.lunch_days,
      dinner_days = excluded.dinner_days, weekly_budget = excluded.weekly_budget,
      meal_budget = excluded.meal_budget,
      max_effort = excluded.max_effort, priorities = excluded.priorities,
      excluded_allergens = excluded.excluded_allergens,
      nutrition_goal = excluded.nutrition_goal, taps = preferences.taps || excluded.taps,
      suggestions_enabled = excluded.suggestions_enabled, updated_at = now()`;
}

export const NO_TAPS: Taps = { levels: [], kinds: [], swapped: [], allergensAnswered: false };

/** What the person tapped in Plan. The same column holds the receiving condition. Excluding any allergen is an answer too, also when older code stored it. Older rows hold more, which is ignored */
export async function getTaps(userId: string): Promise<Taps> {
  const [row] = await db()<{ taps: Partial<Taps>; excludes: boolean }[]>`
    select taps, cardinality(excluded_allergens) > 0 as excludes from preferences where user_id = ${userId}`;
  const { levels, kinds, swapped, allergensAnswered } = { ...NO_TAPS, ...row?.taps };
  return { levels, kinds, swapped, allergensAnswered: allergensAnswered || row?.excludes === true };
}

export async function saveTaps(userId: string, taps: Taps): Promise<void> {
  await db()`update preferences set taps = taps || ${db().json(taps)}, updated_at = now() where user_id = ${userId}`;
}

export async function listAreas(locale: Locale): Promise<Area[]> {
  return db()<Area[]>`
    select id, coalesce(name_translations ->> ${locale}::text, name) as name
    from areas order by areas.name`;
}

/** From the least effort */
export async function listEfforts(locale: Locale): Promise<EffortOption[]> {
  return db()<EffortOption[]>`
    select id, coalesce(name_translations ->> ${locale}::text, name) as name
    from efforts order by rank`;
}

/** Names of the effort limits */
export const getEffortNames = cache(async (locale: Locale) =>
  Object.fromEntries((await listEfforts(locale)).map(({ id, name }) => [id, name])) as Record<Effort, string>,
);

export async function listAllergens(locale: Locale): Promise<Allergen[]> {
  return db()<Allergen[]>`
    select id, coalesce(name_translations ->> ${locale}::text, name) as name, required
    from allergens order by sort`;
}
