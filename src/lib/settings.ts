import "server-only";
import { cache } from "react";
import { db } from "./db";
import type { StoredDays } from "./budget";
import type { SearchSettings } from "./search";
import type { PlanningRules, Preferences } from "./types";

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

/** The preferences of someone who has not stored any */
export type PreferenceSettings = { initial: Omit<Preferences, "areaId" | "receive" | "days"> & StoredDays };

export const getPreferenceSettings = cache(() => readSetting<PreferenceSettings>("preferences"));

export type BudgetRange = { min: number; max: number; step: number };

/** Terms shown in the order review */
export const getCheckoutSettings = cache(() => readSetting<{ creditDays: number }>("checkout"));

/** Whether the chat and the picks of the app are stopped by the operator */
export async function isAgentStopped(): Promise<boolean> {
  return (await db()`select from stops where scope = 'agent' and lifted_at is null`).length > 0;
}

/** Whether dishes can be resold. Off until real payments exist, except in the sample data */
export const isResaleOn = cache(async () => (await findSetting<{ enabled: boolean }>("resale"))?.enabled === true);

export const getSearchSettings = cache(() => readSetting<SearchSettings>("search"));

/** The amounts for the price of one meal. budgets.plan in the row is a weekly amount, which only older code reads */
export const getPanelSettings = cache(async (): Promise<{ budgets: { plan: BudgetRange } }> => {
  const { budgets } = await readSetting<{ budgets: { meal: BudgetRange } }>("panel");
  return { budgets: { plan: budgets.meal } };
});
