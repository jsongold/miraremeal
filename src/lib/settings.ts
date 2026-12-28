import "server-only";
import { cache } from "react";
import { db } from "./db";
import type { SearchSettings } from "./search";
import type { PanelConditions, PlanningRules, Preferences } from "./types";

// Settings live in the settings table. Changes add a row, so who changed what and when is kept.

async function findSetting<T>(key: string): Promise<T | null> {
  const [row] = await db()<{ value: T }[]>`
    select value from settings
    where key = ${key} and effective_from <= now()
    order by effective_from desc, id desc limit 1`;
  return row ? row.value : null;
}

async function readSetting<T>(key: string): Promise<T> {
  const value = await findSetting<T>(key);
  if (value === null) throw new Error(`Missing setting: ${key}`);
  return value;
}

/** Contact for the operator (FR-52). Until it is decided there is no setting, and nothing is shown */
export const getSupport = cache(() => findSetting<{ email: string }>("support"));

/** The strategy each rule uses in the current Mode */
export type Strategies = { registration: string; planning: string };

export const getStrategies = cache(async (): Promise<Strategies> =>
  readSetting<Strategies>(`mode:${await readSetting<string>("mode")}`),
);

/** How plans are built in the current Mode */
export const getPlanningRules = cache(async () =>
  readSetting<PlanningRules>(`planning:${(await getStrategies()).planning}`),
);

/** Budget choices for the preference questions, and the initial values */
export type PreferenceSettings = { budgets: number[]; initial: Omit<Preferences, "areaId"> };

export const getPreferenceSettings = cache(() => readSetting<PreferenceSettings>("preferences"));

type PanelField = "days" | "budget" | "priorities" | "effort" | "kind" | "goal" | "method";
export type BudgetRange = { min: number; max: number; step: number };

/** Conditions in the search panel. fields always show, moreFields are behind a toggle */
export type PanelSettings = {
  fields: PanelField[];
  moreFields: PanelField[];
  kinds: PanelConditions["kind"][];
  budgets: Record<PanelConditions["mode"], BudgetRange>;
};

/** Terms shown in the order review */
export const getCheckoutSettings = cache(() => readSetting<{ creditDays: number }>("checkout"));

export const getSearchSettings = cache(() => readSetting<SearchSettings>("search"));

export const getPanelSettings = cache(() => readSetting<PanelSettings>("panel"));
