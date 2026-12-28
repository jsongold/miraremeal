import type { Metadata } from "next";
import Link from "next/link";
import { putInCart } from "@/app/chat/actions";
import { CartButton } from "@/components/cards/action-button";
import { MealImage } from "@/components/cards/meal-row";
import { Icon } from "@/components/icon";
import { TabBar } from "@/components/tab-bar";
import { addDays, jstDate } from "@/lib/dates";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { findOffers, listLevels } from "@/lib/offers";
import { listAllergens, listEfforts } from "@/lib/preferences";
import { parseQuery, searchDates, searchOffers } from "@/lib/search";
import { getSearchSettings } from "@/lib/settings";
import { getViewer } from "@/lib/viewer";
import { SearchForm } from "./search-form";
import styles from "./search.module.css";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).search.title };
}

/** Find items in a list */
export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const [{ prefs }, locale, messages, settings] = await Promise.all([
    getViewer(), getLocale(), getMessages(), getSearchSettings(),
  ]);
  const m = messages.search;
  const now = new Date();
  const dates = searchDates(jstDate(now), settings);
  const query = parseQuery(await searchParams, settings, jstDate(now));
  const [offers, levels, efforts, allergens] = await Promise.all([
    // Items delivered earlier can still be eaten, so look at receiving days from a week before
    findOffers(prefs, { maxEffort: query.effort ?? "cook", method: query.method, freshMethod: prefs.freshMethod },
      addDays(dates[0]!, -7), addDays(dates.at(-1)!, 1), now, locale),
    listLevels(locale), listEfforts(locale), listAllergens(locale),
  ]);
  const found = searchOffers(query, offers, dates);
  const excluded = allergens.filter(({ id }) => prefs.excludedAllergens.includes(id)).map(({ name }) => name);

  return (
    <>
      <main className={styles.page}>
        <h1>{m.title}</h1>
        <SearchForm query={query} settings={settings} dates={dates} levels={levels} efforts={efforts} count={found.length} />
        <p className="muted">
          {excluded.length ? m.excluded(excluded) : m.noneExcluded}{" "}
          <Link className={styles.link} href="/chat?change=allergens">{m.changeExcluded}</Link>
        </p>
        {found.length === 0 && <p>{m.empty}</p>}
        <ul className={styles.items}>
          {found.map((offer) => (
            <li key={offer.id}>
              <div className={styles.text}>
                <Link className={styles.name} href={`/items/${offer.id}`}>{offer.name}</Link>
                <span>{messages.item.work(offer)}</span>
                <span className="muted">{messages.item.receiving(offer)}</span>
                <span className="muted">{offer.providerName}</span>
                <span className="muted">
                  {Math.round(offer.kcal)}kcal {messages.item.nutrients.protein}{Math.round(offer.protein)}g
                </span>
                <b>{messages.yen(offer.price)}</b>
              </div>
              <div className={styles.plate}>
                <MealImage src={offer.image} width={104} />
                <CartButton offerId={offer.id} action={putInCart.bind(null, false)} className={styles.add} label={m.add(offer.name)}>
                  <Icon name="add" />
                </CartButton>
              </div>
            </li>
          ))}
        </ul>
      </main>
      <TabBar current="search" />
    </>
  );
}
