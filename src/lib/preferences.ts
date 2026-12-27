import "server-only";
import { db } from "./db";
import type { Locale } from "./i18n/locales";
import type { Allergen, Area, Preferences } from "./types";

export async function getPreferences(userId: string): Promise<Preferences | null> {
  const [row] = await db()<Preferences[]>`
    select area_id, lunch_days, dinner_days, weekly_budget, excluded_allergens,
      nutrition_goal, suggestions_enabled
    from preferences where user_id = ${userId}`;
  return row ? { ...row } : null;
}

export async function savePreferences(userId: string, p: Preferences): Promise<void> {
  await db()`
    insert into preferences (user_id, area_id, lunch_days, dinner_days, weekly_budget,
      excluded_allergens, nutrition_goal, suggestions_enabled)
    values (${userId}, ${p.areaId}, ${p.lunchDays}, ${p.dinnerDays}, ${p.weeklyBudget},
      ${p.excludedAllergens}, ${p.nutritionGoal}, ${p.suggestionsEnabled})
    on conflict (user_id) do update set
      area_id = excluded.area_id, lunch_days = excluded.lunch_days,
      dinner_days = excluded.dinner_days, weekly_budget = excluded.weekly_budget,
      excluded_allergens = excluded.excluded_allergens,
      nutrition_goal = excluded.nutrition_goal,
      suggestions_enabled = excluded.suggestions_enabled, updated_at = now()`;
}

export async function listAreas(locale: Locale): Promise<Area[]> {
  return db()<Area[]>`
    select id, coalesce(name_translations ->> ${locale}::text, name) as name
    from areas order by areas.name`;
}

export async function listAllergens(locale: Locale): Promise<Allergen[]> {
  return db()<Allergen[]>`
    select id, coalesce(name_translations ->> ${locale}::text, name) as name, required
    from allergens order by sort`;
}
