import { EFFORTS, GOALS, PANEL_METHODS, PRIORITIES } from "@/lib/options";
import type { BudgetRange, PanelSettings } from "@/lib/settings";
import type { ChatEntry, PanelConditions, Preferences, Weekday } from "@/lib/types";

type Mode = PanelConditions["mode"];

export const TEXT_MAX = 500;

/** Conditions being chosen in the panel. Plans and items remember separate budgets */
export type Draft = Omit<PanelConditions, "budget"> & { budgets: Record<Mode, number> };

export function toConditions({ budgets, ...rest }: Draft): PanelConditions {
  return { ...rest, budget: budgets[rest.mode] };
}

/** Every amount in the range */
export const amountsOf = ({ min, max, step }: BudgetRange): number[] =>
  Array.from({ length: Math.floor((max - min) / step) + 1 }, (_, i) => min + i * step);

/** The nearest amount the slider can take, rounded down */
const fit = (budget: number, { min, max, step }: BudgetRange) =>
  Math.min(max, min + Math.max(0, Math.floor((budget - min) / step)) * step);

/** The initial conditions, from the preferences. The budget per item is the weekly budget divided by the number of meals */
export function registeredDraft(prefs: Preferences, { budgets }: PanelSettings): Draft {
  const perMeal = prefs.weeklyBudget / (prefs.lunchDays.length + prefs.dinnerDays.length);
  return {
    mode: "plan",
    lunchDays: prefs.lunchDays,
    dinnerDays: prefs.dinnerDays,
    budgets: { plan: fit(prefs.weeklyBudget, budgets.plan), items: fit(perMeal, budgets.items) },
    kind: "any",
    goal: prefs.nutritionGoal,
    maxEffort: prefs.maxEffort,
    priorities: prefs.priorities,
    method: "any",
  };
}

/** Conditions for opening the panel from an earlier search */
export function draftFrom(conditions: PanelConditions, base: Draft, { budgets }: PanelSettings): Draft {
  const { mode, lunchDays, dinnerDays, budget, kind, goal, maxEffort, priorities, method } = conditions;
  return {
    mode, lunchDays, dinnerDays, kind, goal, maxEffort, priorities,
    method: method === "registered" ? "any" : method,
    budgets: { ...base.budgets, [mode]: fit(budget, budgets[mode]) },
  };
}

/** The conditions of the last search, or the preferences if there is none */
export function lastSearchedDraft(entries: ChatEntry[], registered: Draft, settings: PanelSettings): Draft {
  return entries.reduce(
    (draft, entry) => (entry.kind === "request" ? draftFrom(entry.conditions, draft, settings) : draft),
    registered,
  );
}

function parseDays(value: unknown): Weekday[] | null {
  if (!Array.isArray(value) || value.length > 7) return null;
  if (!value.every((day) => Number.isInteger(day) && day >= 0 && day <= 6)) return null;
  return ([...new Set(value)] as Weekday[]).sort((a, b) => a - b);
}

/** Checks conditions sent from the browser. null if anything is wrong */
export function parseConditions(input: unknown, { budgets, kinds }: PanelSettings): PanelConditions | null {
  if (typeof input !== "object" || input === null) return null;
  const { mode, budget, ...rest } = input as Record<string, unknown>;
  const lunchDays = parseDays(rest.lunchDays);
  const dinnerDays = parseDays(rest.dinnerDays);
  if (mode !== "plan" && mode !== "items") return null;
  if (!lunchDays || !dinnerDays || lunchDays.length + dinnerDays.length === 0) return null;
  if (typeof budget !== "number" || fit(budget, budgets[mode]) !== budget) return null;
  if (!Array.isArray(rest.priorities)) return null;
  const chosen = rest.priorities as unknown[];
  const priorities = PRIORITIES.filter((p) => chosen.includes(p));
  if (priorities.length !== chosen.length) return null;
  const kind = kinds.find((k) => k === rest.kind);
  const goal = GOALS.find((g) => g === rest.goal);
  const maxEffort = EFFORTS.find((e) => e === rest.maxEffort);
  const method = PANEL_METHODS.find((w) => w === rest.method);
  if (!kind || !goal || !maxEffort || !method) return null;
  return { mode, lunchDays, dinnerDays, budget, kind, goal, maxEffort, priorities, method };
}
