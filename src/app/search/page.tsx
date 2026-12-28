import type { Metadata } from "next";
import Link from "next/link";
import { loadExcludedNames } from "@/app/me/allergens/load";
import { allergensPath } from "@/app/me/allergens/path";
import { MealImage } from "@/components/cards/meal-row";
import { Icon } from "@/components/icon";
import { PickButton } from "@/components/pick-button";
import { TabBar } from "@/components/tab-bar";
import { amountsOf } from "@/lib/budget";
import { addDays, jstDate } from "@/lib/dates";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { findOffers, listLevels } from "@/lib/offers";
import { countDishes, getPickedMenus } from "@/lib/order-draft";
import { listEfforts } from "@/lib/preferences";
import { parseQuery, queryString, searchDates, searchOffers } from "@/lib/search";
import { getPanelSettings, getSearchSettings } from "@/lib/settings";
import { getViewer } from "@/lib/viewer";
import { SearchPanel } from "./search-panel";
import styles from "./search.module.css";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).search.title };
}

/** Find dishes and pick them. When they arrive is decided in Orders */
export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const [{ userId, prefs }, locale, messages, settings, { budgets }] = await Promise.all([
    getViewer(), getLocale(), getMessages(), getSearchSettings(), getPanelSettings(),
  ]);
  const m = messages.search;
  const now = new Date();
  const dates = searchDates(jstDate(now), settings);
  const prices = amountsOf(budgets.plan);
  const query = parseQuery(await searchParams, settings, prices);
  const [offers, levels, efforts, excluded, order] = await Promise.all([
    // Items delivered earlier can still be eaten, so look at receiving days from a week before
    findOffers(prefs, { maxEffort: query.effort ?? "cook", method: query.method, freshMethod: prefs.freshMethod },
      addDays(dates[0]!, -7), addDays(dates.at(-1)!, 1), now, locale),
    listLevels(locale), listEfforts(locale), loadExcludedNames(), userId ? getPickedMenus(userId) : [],
  ]);
  const found = searchOffers(query, offers, dates);
  const picked = new Map(order.map((dish) => [dish.menuId, dish.count]));
  const conditions = queryString(query);

  return (
    <>
      <h1 className={styles.hidden}>{m.title}</h1>
      {/* Other conditions start from the top of the list */}
      <main key={conditions} className={styles.page}>
        {found.length === 0 && (
          <div className={styles.empty}>
            <p>{conditions ? m.noMatch : m.empty}</p>
            {/* Allergens are not part of the address, so this never brings them back */}
            {conditions && <Link className="chip" href="/search">{m.clear}</Link>}
          </div>
        )}
        <ul className={styles.items} aria-label={m.results}>
          {found.map((offer) => (
            <li key={offer.menuId}>
              <div className={styles.text}>
                <Link className={styles.name} href={`/items/${offer.id}`} scroll={false}>{offer.name}</Link>
                <span>{messages.item.work(offer)}</span>
                <span className="muted">{offer.providerName}</span>
                <span className="muted">
                  {Math.round(offer.kcal)}kcal {messages.item.nutrients.protein}{Math.round(offer.protein)}g
                </span>
                <b>{messages.yen(offer.price)}</b>
              </div>
              <div className={styles.plate}>
                <MealImage src={offer.image} width={104} />
                <PickButton menuId={offer.menuId} name={offer.name} count={picked.get(offer.menuId) ?? 0} className={styles.add} />
              </div>
            </li>
          ))}
        </ul>
      </main>
      <SearchPanel query={query} settings={settings} prices={prices} levels={levels} efforts={efforts} count={found.length}>
        <Link className={styles.allergens} href={allergensPath()} scroll={false}>
          <span>{m.excluded(excluded)}</span><Icon name="next" size={16} />
        </Link>
        {order.length > 0 && (
          <div className={styles.picked}>
            <p>{m.picked(countDishes(order))}<b>{messages.yen(order.reduce((sum, dish) => sum + dish.price * dish.count, 0))}</b></p>
            <Link className="button" href="/orders">{m.decideDays}</Link>
          </div>
        )}
      </SearchPanel>
      <TabBar current="search" />
    </>
  );
}
