import { loadExcludedNames } from "@/app/me/allergens/load";
import { amountsOf } from "@/lib/budget";
import { getInOrders, NOTHING_PICKED, recommendDishes } from "@/lib/chat";
import { addDays, jstDate } from "@/lib/dates";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { findOffers, getShopPlaces, listLevels } from "@/lib/offers";
import { listEfforts } from "@/lib/preferences";
import { NO_CONDITIONS, parseQuery, searchDates, searchOffers } from "@/lib/search";
import { getPanelSettings, getSearchSettings } from "@/lib/settings";
import { getViewer } from "@/lib/viewer";
import { FindPanel } from "./find-panel";

/** Where to search by words and conditions together. It counts what matches, and Search shows it */
export async function Find({ params }: { params: Record<string, string | string[] | undefined> }) {
  const [{ userId, prefs }, locale, settings, { budgets }, excluded] = await Promise.all([
    getViewer(), getLocale(), getSearchSettings(), getPanelSettings(), loadExcludedNames(),
  ]);
  const prices = amountsOf(budgets.plan);
  // The panel looks for the words itself, while they are typed
  const { text, ...query } = parseQuery(params, settings, prices);
  const messages = await getMessages();
  const now = new Date();
  const dates = searchDates(jstDate(now), settings);
  const picked = userId ? await getInOrders(userId, prefs, locale, now) : NOTHING_PICKED;
  const [offers, levels, efforts, recommended, places] = await Promise.all([
    findOffers(prefs, { maxEffort: query.effort ?? "cook" }, addDays(dates[0]!, -7), addDays(dates.at(-1)!, 1), now, locale),
    listLevels(locale), listEfforts(locale), recommendDishes(prefs, picked, locale, now), getShopPlaces(prefs.areaId),
  ]);
  const dishes = searchOffers({ ...query, text: "" }, offers, dates).map(({ id, menuId, name, image, price, providerName }) =>
    ({ id, menuId, name, image, price, providerName, liked: picked.likes.includes(menuId) }));
  const nearby = searchOffers(NO_CONDITIONS, offers.filter((offer) => offer.method === "pickup"), dates).flatMap(({ id, name, image, providerId }) => {
    const shop = places.get(providerId);
    return shop ? [{ id, name, image, shop }] : [];
  });
  return (
    <FindPanel dishes={dishes} nearby={nearby} query={{ ...query, text }} receive={prefs.receive} settings={settings} prices={prices}
      levels={levels.map(({ id, name }) => ({ id, name }))} efforts={efforts} allergens={messages.search.excluded(excluded)}
      recommended={recommended.flatMap((menuId) => dishes.find((dish) => dish.menuId === menuId) ?? [])} />
  );
}
