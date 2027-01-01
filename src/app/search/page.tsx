import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { HomeBar } from "@/components/home-bar";
import { Icon } from "@/components/icon";
import { LikeButton } from "@/components/like-button";
import { amountsOf } from "@/lib/budget";
import { getInOrders, NOTHING_PICKED } from "@/lib/chat";
import { addDays, jstDate } from "@/lib/dates";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { countUnread } from "@/lib/inbox";
import { findOffers, getShopPlaces, listLevels } from "@/lib/offers";
import { chatConditions, DETAILS, NO_CONDITIONS, parseQuery, queryString, searchDates, searchOffers } from "@/lib/search";
import { getPanelSettings, getSearchSettings } from "@/lib/settings";
import type { Offer } from "@/lib/types";
import { getViewer } from "@/lib/viewer";
import { Nearby } from "./nearby";
import { OpenPanel } from "./open-panel";
import { SearchControls } from "./search-controls";
import styles from "./search.module.css";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).search.title };
}

/** The top screen. Find dishes and like them. The week is put together in Orders */
export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const [{ userId, prefs }, locale, messages, settings, { budgets }] = await Promise.all([
    getViewer(), getLocale(), getMessages(), getSearchSettings(), getPanelSettings(),
  ]);
  const m = messages.search;
  const now = new Date();
  const dates = searchDates(jstDate(now), settings);
  const params = await searchParams;
  const query = parseQuery(params, settings, amountsOf(budgets.plan));
  const [offers, levels, picked, places] = await Promise.all([
    // Items delivered earlier can still be eaten, so look at receiving days from a week before
    findOffers(prefs, { maxEffort: query.effort ?? "cook" },
      addDays(dates[0]!, -7), addDays(dates.at(-1)!, 1), now, locale),
    listLevels(locale),
    userId ? getInOrders(userId, prefs, locale, now) : NOTHING_PICKED,
    getShopPlaces(prefs.areaId),
  ]);
  const { likes, placed, meals } = picked;
  const unread = userId ? await countUnread(userId, prefs, picked, now) : 0;
  const found = searchOffers(query, offers, dates);
  const conditions = queryString(query);
  const forChat = queryString(chatConditions(query));
  const panel = params.find !== undefined ? `/find${conditions}` : params.chat === undefined ? null
    : params.chat ? `/chat?${new URLSearchParams({ plan: String(params.chat) })}` : `/chat${forChat}`;
  // What the bar tells, in the order of the panel
  const names = [
    ...(query.text ? [query.text] : []), ...query.kind.map((kind) => messages.kinds[kind]),
    ...levels.filter(({ id }) => query.level.includes(id)).map(({ name }) => name),
    ...(query.price !== null ? [m.upTo(messages.yen(query.price))] : []),
    ...DETAILS.filter((key) => query[key] !== null).map((key) => m.names[key]),
    ...(query.sort !== NO_CONDITIONS.sort ? [m.sorts[query.sort]] : []),
  ];
  const days = prefs.days.length;

  const inside = (offer: Offer) => (
    <>
      <div className={styles.picture}>
        {offer.image && <Image src={offer.image} alt="" width={216} height={156} />}
        <LikeButton menuId={offer.menuId} name={offer.name} liked={likes.includes(offer.menuId)} className={styles.like} />
      </div>
      <Link className={styles.name} href={`/items/${offer.id}`} scroll={false}>{offer.name}</Link>
      <span><b>{messages.yen(offer.price)}</b> ・ {messages.item.work(offer)}</span>
      <span className="muted">{offer.providerName}</span>
      <span className="muted">{Math.round(offer.kcal)}kcal ・ {messages.item.nutrients.protein}{Math.round(offer.protein)}g</span>
    </>
  );
  // The distance only matters for what is picked up
  const nearby = conditions ? [] : searchOffers(query, offers.filter((offer) => offer.method === "pickup"), dates)
    .flatMap((offer) => {
      const shop = places.get(offer.providerId);
      return shop ? [{ id: offer.menuId, shop, card: inside(offer) }] : [];
    });

  const card = (offer: Offer) => <li key={offer.menuId} className={styles.card}>{inside(offer)}</li>;

  return (
    <>
      <h1 className={styles.hidden}>{m.title}</h1>
      <main className={styles.page}>
        {!conditions && (
          <section className={styles.hero}>
            <div>
              <h2>{meals.length === 0 ? m.start : m.week(meals.length, days)}</h2>
              <Link href={meals.length === 0 ? "/chat" : "/orders"} scroll={meals.length > 0}>{meals.length === 0 ? m.toChat : m.toOrders}</Link>
            </div>
            <Image src="/meals/saba.svg" alt="" width={180} height={130} priority />
            <Image src="/meals/bibimbap.svg" alt="" width={130} height={94} priority />
          </section>
        )}
        <div className={styles.sheet}>
          <SearchControls query={query} receive={prefs.receive} count={found.length} />
          {found.length === 0 && (
            <div className={styles.empty}>
              <p>{conditions ? m.noMatch : m.empty}</p>
              {conditions && <Link className="chip" href="/search" replace scroll={false}>{m.clear}</Link>}
            </div>
          )}
          {nearby.length > 0 && <Nearby dishes={nearby} />}
          {conditions ? (
            found.length > 0 && (
              <section className={styles.group} aria-label={m.results}>
                <h2>{m.count(found.length)}</h2>
                <ul className={styles.grid}>{found.map(card)}</ul>
              </section>
            )
          ) : (
            // The least work comes first
            [...levels].sort((a, b) => b.id - a.id).map(({ id, name }) => {
              const own = found.filter((offer) => offer.level === id);
              return own.length > 0 && (
                <section key={id} className={styles.group} aria-label={name}>
                  <div className={styles.title}>
                    <h2>{name}</h2>
                    <Link className="round" href={`/search${queryString({ ...NO_CONDITIONS, level: [id] })}`} aria-label={m.seeAll(name)}><Icon name="forward" /></Link>
                  </div>
                  <ul className={styles.row}>{own.map(card)}</ul>
                </section>
              );
            })
          )}
        </div>
      </main>
      <OpenPanel search={`/search${conditions}`} panel={panel} />
      <HomeBar current="search" inOrder={placed.length} unread={unread} conditions={forChat} floating>
        {names.length > 0 && (
          <div>
            <Link href={`/find${conditions}`} scroll={false}><Icon name="search" size={24} /><span>{messages.find.chosen(names)}</span></Link>
            <Link href="/search" replace scroll={false} aria-label={m.clear}><Icon name="close" /></Link>
          </div>
        )}
      </HomeBar>
    </>
  );
}
