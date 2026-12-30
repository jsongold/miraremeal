"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { NearbyDishes } from "@/app/search/nearby";
import { BackButton } from "@/components/back-button";
import { MealImage } from "@/components/cards/meal-row";
import { HomeBar } from "@/components/home-bar";
import { Icon } from "@/components/icon";
import { useMessages } from "@/lib/i18n/client";
import { FOOD_PICTURES, LEVEL_PICTURES } from "@/lib/pictures";
import { FOODS, matchesText, NO_CONDITIONS, queryString, TEXT_MAX } from "@/lib/search";
import type { Place } from "@/lib/distance";
import type { Level } from "@/lib/types";
import styles from "./find.module.css";

type Tile = { id: string; name: string; image: string | null };
type Dish = Tile & { price: number; providerName: string; liked: boolean };

const RECENT = "recent-searches";
const MAX_RECENT = 6;
const SHOWN = 10;

// Kept in this browser only
const listeners = new Set<() => void>();
const readRecent = () => { try { return localStorage.getItem(RECENT) ?? "[]"; } catch { return "[]"; } };
function writeRecent(words: string[]) {
  try { localStorage.setItem(RECENT, JSON.stringify(words)); } catch { /* Private windows may refuse. Searching still works */ }
  listeners.forEach((listener) => listener());
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
function parseRecent(stored: string): string[] {
  try {
    const words: unknown = JSON.parse(stored);
    return Array.isArray(words) ? words.filter((word) => typeof word === "string").slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

const resultsFor = (part: Partial<typeof NO_CONDITIONS>) => `/search${queryString({ ...NO_CONDITIONS, ...part })}`;

export function FindScreen({ dishes, recommended, nearby, levels, text: first, inOrder }: {
  dishes: Dish[]; /** Best first */ recommended: Tile[]; /** To pick up */ nearby: (Tile & { shop: Place })[]; levels: { id: Level; name: string }[]; text: string; inOrder: number;
}) {
  const messages = useMessages();
  const m = messages.find;
  const router = useRouter();
  const [text, setText] = useState(first);
  const recent = parseRecent(useSyncExternalStore(subscribe, readRecent, () => "[]"));
  const words = text.trim();
  const found = words ? dishes.filter((dish) => matchesText(words, dish)) : [];
  const liked = dishes.filter((dish) => dish.liked);

  const remember = (word: string) => writeRecent([word, ...recent.filter((other) => other !== word)].slice(0, MAX_RECENT));
  const tile = ({ id, name, image }: Tile, meters?: number) => (
    <li key={id}><Link href={`/items/${id}`} scroll={false}>
      <span className={styles.picture}><MealImage src={image} width={72} /></span>
      {meters !== undefined && <b>{messages.search.nearby.distance(meters)}</b>}<span>{name}</span>
    </Link></li>
  );
  const kind = (key: string | number, name: string, image: string, href: string) => (
    <li key={key}><Link href={href}><span className={styles.picture}><MealImage src={image} width={72} /></span><span>{name}</span></Link></li>
  );

  return (
    <>
      <main className={styles.page}>
        <h1 className={styles.hidden}>{messages.nav.search}</h1>
        {words ? (
          <>
            <p role="status" className="muted">{found.length > 0 ? messages.search.count(found.length) : messages.search.noMatch}</p>
            <ul className={styles.found}>
              {found.map((dish) => (
                <li key={dish.id}>
                  <Link href={`/items/${dish.id}`} scroll={false} onClick={() => remember(words)}>
                    <span className={styles.picture}><MealImage src={dish.image} width={52} /></span>
                    <span><b>{dish.name}</b><span className="muted">{dish.providerName}</span></span>
                    <span>{messages.yen(dish.price)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            {recent.length > 0 && (
              <section>
                <div className={styles.head}><h2>{m.recent}</h2><button type="button" onClick={() => writeRecent([])}>{m.forget}</button></div>
                <div className={styles.recent}>
                  {recent.map((word) => <Link key={word} href={resultsFor({ text: word })}><Icon name="clock" />{word}</Link>)}
                </div>
              </section>
            )}
            {liked.length > 0 && <section><h2>{m.liked}</h2><ul className={`${styles.tiles} ${styles.round}`}>{liked.map((dish) => tile(dish))}</ul></section>}
            {recommended.length > 0 && <section><h2>{m.recommended}</h2><ul className={styles.tiles}>{recommended.slice(0, SHOWN).map((dish) => tile(dish))}</ul></section>}
            {nearby.length > 0 && (
              <section>
                <h2>{messages.search.nearby.title}</h2>
                <NearbyDishes dishes={nearby}>{(near) => <ul className={styles.tiles}>{near.map((dish) => tile(dish, dish.meters))}</ul>}</NearbyDishes>
              </section>
            )}
            <section><h2>{messages.search.foods}</h2><ul className={styles.tiles}>
              {FOODS.map((food) => kind(food, messages.kinds[food], FOOD_PICTURES[food], resultsFor({ kind: [food] })))}
            </ul></section>
            <section><h2>{messages.search.fields.level}</h2><ul className={styles.tiles}>
              {levels.map(({ id, name }) => kind(id, name, LEVEL_PICTURES[id], resultsFor({ level: [id] })))}
            </ul></section>
            <section><h2>{m.easy}</h2><ul className={`${styles.tiles} ${styles.two}`}>{dishes.slice(0, SHOWN).map((dish) => tile(dish))}</ul></section>
          </>
        )}
      </main>
      <HomeBar current="search" inOrder={inOrder} floating>
        <form className={styles.box} role="search" onSubmit={(e) => {
          e.preventDefault();
          if (words) remember(words);
          router.push(resultsFor({ text: words }));
        }}>
          <BackButton fallback="/search" round />
          {/* The person came here to type */}
          <input type="search" autoFocus value={text} maxLength={TEXT_MAX} enterKeyHint="search" placeholder={m.placeholder} aria-label={m.placeholder}
            onChange={(e) => setText(e.target.value)} />
        </form>
      </HomeBar>
    </>
  );
}
