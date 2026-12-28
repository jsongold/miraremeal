import "server-only";
import { cache } from "react";
import { db } from "./db";
import type { SearchSettings } from "./search";
import type { PanelConditions, PlanningRules, Preferences } from "./types";

// 設定は settings の表に持つ。変更は行を足して行うので、変えた人と日時が残る。

async function findSetting<T>(key: string): Promise<T | null> {
  const [row] = await db()<{ value: T }[]>`
    select value from settings
    where key = ${key} and effective_from <= now()
    order by effective_from desc, id desc limit 1`;
  return row ? row.value : null;
}

async function readSetting<T>(key: string): Promise<T> {
  const value = await findSetting<T>(key);
  if (value === null) throw new Error(`設定がありません: ${key}`);
  return value;
}

/** 運営者への問い合わせ先（FR-52）。決まるまでは設定がなく、画面にも出さない */
export const getSupport = cache(() => findSetting<{ email: string }>("support"));

/** 今の Mode で、それぞれの決まりごとに使う戦略の名前 */
export type Strategies = { registration: string; planning: string };

export const getStrategies = cache(async (): Promise<Strategies> =>
  readSetting<Strategies>(`mode:${await readSetting<string>("mode")}`),
);

/** 今の Mode での、献立の組み方 */
export const getPlanningRules = cache(async () =>
  readSetting<PlanningRules>(`planning:${(await getStrategies()).planning}`),
);

/** 好みの質問に出す予算の選択肢と、最初の値 */
export type PreferenceSettings = { budgets: number[]; initial: Omit<Preferences, "areaId"> };

export const getPreferenceSettings = cache(() => readSetting<PreferenceSettings>("preferences"));

type PanelField = "days" | "budget" | "priorities" | "effort" | "kind" | "goal" | "method";
export type BudgetRange = { min: number; max: number; step: number };

/** 操作パネルに出す条件。fields は最初から見せ、moreFields は開いて選ぶ */
export type PanelSettings = {
  fields: PanelField[];
  moreFields: PanelField[];
  kinds: PanelConditions["kind"][];
  budgets: Record<PanelConditions["mode"], BudgetRange>;
};

/** 購入の確認で示す条件 */
export const getCheckoutSettings = cache(() => readSetting<{ creditDays: number }>("checkout"));

export const getSearchSettings = cache(() => readSetting<SearchSettings>("search"));

export const getPanelSettings = cache(() => readSetting<PanelSettings>("panel"));
