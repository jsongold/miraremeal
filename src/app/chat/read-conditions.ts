import "server-only";
import { amountsOf } from "@/lib/budget";
import { chatConditions, parseQuery, type SearchQuery } from "@/lib/search";
import { getPanelSettings, getSearchSettings } from "@/lib/settings";

/** The conditions of Search that the chat follows, from an address */
export async function readConditions(params: Record<string, string | string[] | undefined>): Promise<SearchQuery> {
  const [settings, { budgets }] = await Promise.all([getSearchSettings(), getPanelSettings()]);
  return chatConditions(parseQuery(params, settings, amountsOf(budgets.plan)));
}
