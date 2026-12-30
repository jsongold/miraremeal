import type { Metadata } from "next";
import { getInOrders, NOTHING_PICKED } from "@/lib/chat";
import { addDays, jstDate } from "@/lib/dates";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { findOffers, listLevels } from "@/lib/offers";
import { NO_CONDITIONS, searchDates, searchOffers } from "@/lib/search";
import { getSearchSettings } from "@/lib/settings";
import { getViewer } from "@/lib/viewer";
import { FindScreen } from "./find-screen";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).nav.search };
}

/** Where to search by words or go on to a kind of dish */
export default async function FindPage({ searchParams }: PageProps<"/find">) {
  const [{ userId, prefs }, locale, settings, { text }] = await Promise.all([getViewer(), getLocale(), getSearchSettings(), searchParams]);
  const now = new Date();
  const dates = searchDates(jstDate(now), settings);
  const [offers, levels, { likes, placed }] = await Promise.all([
    findOffers(prefs, { maxEffort: "cook" }, addDays(dates[0]!, -7), addDays(dates.at(-1)!, 1), now, locale),
    listLevels(locale), userId ? getInOrders(userId, prefs, locale, now) : NOTHING_PICKED,
  ]);
  const dishes = searchOffers(NO_CONDITIONS, offers, dates).map(({ id, menuId, name, image, price, providerName }) =>
    ({ id, name, image, price, providerName, liked: likes.includes(menuId) }));
  return (
    <FindScreen dishes={dishes} levels={levels.map(({ id, name }) => ({ id, name }))} text={typeof text === "string" ? text : ""} inOrder={placed.length} />
  );
}
