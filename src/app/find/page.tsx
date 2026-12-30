import type { Metadata } from "next";
import { getInOrders, NOTHING_PICKED, recommendDishes } from "@/lib/chat";
import { addDays, jstDate } from "@/lib/dates";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { findOffers, getShopPlaces, listLevels } from "@/lib/offers";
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
  const picked = userId ? await getInOrders(userId, prefs, locale, now) : NOTHING_PICKED;
  const [offers, levels, recommended, places] = await Promise.all([
    findOffers(prefs, { maxEffort: "cook" }, addDays(dates[0]!, -7), addDays(dates.at(-1)!, 1), now, locale),
    listLevels(locale), recommendDishes(prefs, picked, locale, now), getShopPlaces(prefs.areaId),
  ]);
  const dishes = searchOffers(NO_CONDITIONS, offers, dates).map(({ id, menuId, name, image, price, providerName }) =>
    ({ id, menuId, name, image, price, providerName, liked: picked.likes.includes(menuId) }));
  const nearby = searchOffers(NO_CONDITIONS, offers.filter((offer) => offer.method === "pickup"), dates).flatMap(({ id, name, image, providerId }) => {
    const shop = places.get(providerId);
    return shop ? [{ id, name, image, shop }] : [];
  });
  return (
    <FindScreen dishes={dishes} nearby={nearby} levels={levels.map(({ id, name }) => ({ id, name }))}
      recommended={recommended.flatMap((menuId) => dishes.find((dish) => dish.menuId === menuId) ?? [])}
      text={typeof text === "string" ? text : ""} inOrder={picked.placed.length} />
  );
}
