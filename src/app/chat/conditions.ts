import { GOAL_NAMES, KIND_NAMES } from "@/lib/labels";
import type { ChatEntry, Preferences, SearchConditions, Weekday } from "@/lib/types";

type Mode = SearchConditions["mode"];

/** 予算のスライダーの範囲（円）。献立は1週間、商品は1食 */
export const BUDGET_RANGES = {
  plan: { label: "週の予算", min: 2000, max: 10000, step: 500 },
  items: { label: "1食の予算", min: 700, max: 1000, step: 50 },
} as const;

export const TEXT_MAX = 500;

/** パネルで選んでいる途中の条件。予算は献立と商品で別々に覚える */
export type Draft = Omit<SearchConditions, "budget"> & { budgets: Record<Mode, number> };

export function toConditions({ budgets, ...rest }: Draft): SearchConditions {
  return { ...rest, budget: budgets[rest.mode] };
}

/** 登録した好みから作る、最初の条件。1食の予算は、1週間の予算を食数で割って決める */
export function registeredDraft(prefs: Preferences): Draft {
  const { min, max, step } = BUDGET_RANGES.items;
  const perMeal = prefs.weeklyBudget / (prefs.lunchDays.length + prefs.dinnerDays.length);
  return {
    mode: "plan",
    lunchDays: prefs.lunchDays,
    dinnerDays: prefs.dinnerDays,
    budgets: {
      plan: prefs.weeklyBudget,
      items: Math.min(max, Math.max(min, Math.floor(perMeal / step) * step)),
    },
    kind: "any",
    goal: prefs.nutritionGoal,
  };
}

/** 前に探した条件。まだ探していなければ、登録した好み */
export function lastSearchedDraft(entries: ChatEntry[], registered: Draft): Draft {
  return entries.reduce((draft, entry) => {
    const conditions =
      entry.kind === "items" ? entry.results.conditions
      : entry.kind === "proposal" && entry.plan.source === "panel" ? entry.plan.conditions
      : null;
    if (!conditions) return draft;
    const { budget, ...rest } = conditions;
    return { ...rest, budgets: { ...draft.budgets, [rest.mode]: budget } };
  }, registered);
}

function parseDays(value: unknown): Weekday[] | null {
  if (!Array.isArray(value) || value.length > 7) return null;
  if (!value.every((day) => Number.isInteger(day) && day >= 0 && day <= 6)) return null;
  return ([...new Set(value)] as Weekday[]).sort((a, b) => a - b);
}

/** 画面から届いた条件を確かめる。1つでもおかしければ null */
export function parseConditions(input: unknown): SearchConditions | null {
  if (typeof input !== "object" || input === null) return null;
  const { mode, lunchDays, dinnerDays, budget, kind, goal } = input as Record<string, unknown>;
  const lunch = parseDays(lunchDays);
  const dinner = parseDays(dinnerDays);
  if (mode !== "plan" && mode !== "items") return null;
  if (!lunch || !dinner || lunch.length + dinner.length === 0) return null;
  const { min, max, step } = BUDGET_RANGES[mode];
  if (typeof budget !== "number" || !(budget >= min && budget <= max) || budget % step !== 0) return null;
  if (typeof kind !== "string" || !Object.hasOwn(KIND_NAMES, kind)) return null;
  if (typeof goal !== "string" || !Object.hasOwn(GOAL_NAMES, goal)) return null;
  return {
    mode, lunchDays: lunch, dinnerDays: dinner, budget,
    kind: kind as SearchConditions["kind"], goal: goal as SearchConditions["goal"],
  };
}
