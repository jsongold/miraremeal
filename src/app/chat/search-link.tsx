import Link from "next/link";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { getEffortNames } from "@/lib/preferences";
import { queryFrom, queryString } from "@/lib/search";
import { getSearchSettings } from "@/lib/settings";
import type { PanelConditions } from "@/lib/types";

/** Opens Search with the same conditions, as far as Search has them */
export async function SearchLink({ conditions }: { conditions: PanelConditions }) {
  const [m, efforts, settings] = await Promise.all([
    getMessages(), getLocale().then(getEffortNames), getSearchSettings(),
  ]);
  const query = queryFrom(conditions, settings);
  const names = [
    ...(query.meal ? [m.mealTimes[query.meal]] : []),
    ...(query.price === null ? [] : [m.search.upTo(m.yen(query.price))]),
    ...(query.effort ? [m.search.upTo(efforts[query.effort])] : []),
    ...(query.method === "any" ? [] : [m.search.methods[query.method]]),
    m.search.sorts[query.sort],
  ];
  return <Link className="chip" href={`/search${queryString(query)}`}>{m.talk.seeMore(names)}</Link>;
}
