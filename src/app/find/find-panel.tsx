"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { allergensPath } from "@/app/me/allergens/path";
import { NearbyDishes } from "@/app/search/nearby";
import { useReceive, WAYS } from "@/app/search/use-receive";
import { MealImage } from "@/components/cards/meal-row";
import { Icon } from "@/components/icon";
import { CloseSheetButton } from "@/components/sheet";
import { useMessages } from "@/lib/i18n/client";
import { EFFORTS } from "@/lib/options";
import type { Place } from "@/lib/distance";
import {
  DETAILS, FOODS, matchesText, NO_CONDITIONS, queryString, type SearchQuery, type SearchSettings, SORTS, STORAGES, TEXT_MAX, toggled,
} from "@/lib/search";
import type { EffortOption, Level, Method } from "@/lib/types";
import styles from "./find.module.css";

type Tile = { id: string; name: string; image: string | null };
type Dish = Tile & { price: number; providerName: string; liked: boolean };

const RECENT = "recent-searches";
const MAX_RECENT = 6;
const SHOWN = 10;
/** Matches to go to directly, above the conditions */
const MAX_FOUND = 5;
/** The slider for the price waits until it rests */
const REST = 250;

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

function Select<T extends string | number>({ label, value, options, onPick }: {
  label: string; value: T | null; options: readonly (readonly [T | null, string])[]; onPick: (value: T | null) => void;
}) {
  return (
    <label>
      <span>{label}</span>
      <select value={String(value ?? "")} onChange={(e) => onPick(options.find(([v]) => String(v ?? "") === e.target.value)?.[0] ?? null)}>
        {options.map(([v, name]) => <option key={String(v)} value={String(v ?? "")}>{name}</option>)}
      </select>
    </label>
  );
}

/** Words and conditions together. Every choice changes the count, and the button shows the dishes in Search */
export function FindPanel({ dishes, recommended, nearby, query: stored, receive, settings, prices, levels, efforts, allergens }: {
  /** What matches the conditions, whatever the words */
  dishes: Dish[];
  /** Best first */ recommended: Tile[]; /** To pick up */ nearby: (Tile & { shop: Place })[];
  query: SearchQuery; receive: Method[]; settings: SearchSettings; /** Limits for the price of one meal */ prices: number[];
  levels: { id: Level; name: string }[]; efforts: EffortOption[]; allergens: string;
}) {
  const messages = useMessages();
  const m = messages.find;
  const s = messages.search;
  const router = useRouter();
  // The address has the words when coming back from a dish
  const [text, setText] = useState(useSearchParams().get("text") ?? "");
  const [query, show] = useOptimistic(stored);
  const [price, setPrice] = useState(stored.price);
  const { way, choose, saving, error } = useReceive(receive);
  const [pending, startTransition] = useTransition();
  const recent = parseRecent(useSyncExternalStore(subscribe, readRecent, () => "[]"));
  const words = text.trim();
  const found = words ? dishes.filter((dish) => matchesText(words, dish)) : dishes;
  const liked = dishes.filter((dish) => dish.liked);
  const none = queryString({ ...query, text: "" }) === "";

  const remember = () => { if (words) writeRecent([words, ...recent.filter((other) => other !== words)].slice(0, MAX_RECENT)); };
  const address = (path: string, next: SearchQuery) => `${path}${queryString({ ...next, price, text: words })}`;
  function change(part: Partial<SearchQuery>) {
    const next = { ...query, price, text: words, ...part };
    startTransition(() => {
      show(next);
      router.replace(`/find${queryString(next)}`, { scroll: false });
    });
  }
  const resting = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(resting.current), []);
  function slide(next: number | null) {
    setPrice(next);
    clearTimeout(resting.current);
    resting.current = setTimeout(() => change({ price: next }), REST);
  }
  /** Before going to a dish, so that coming back finds the same words */
  const leave = () => { remember(); window.history.replaceState(window.history.state, "", address("/find", query)); };

  const tile = ({ id, name, image }: Tile, meters?: number) => (
    <li key={id}><Link href={`/items/${id}`} scroll={false}>
      <span className={styles.picture}><MealImage src={image} width={72} /></span>
      {meters !== undefined && <b>{s.nearby.distance(meters)}</b>}<span>{name}</span>
    </Link></li>
  );
  const chip = (key: string | number, name: string, pressed: boolean, onClick: () => void) => (
    <button key={key} type="button" className="chip" aria-pressed={pressed} onClick={onClick}>{name}</button>
  );
  const limits = (values: number[], name: (value: number) => string) => [[null, s.any] as const, ...values.map((v) => [v, name(v)] as const)];
  const detail = (key: (typeof DETAILS)[number]) => {
    const props = { label: s.names[key], onPick: (value: unknown) => change({ [key]: value }) };
    switch (key) {
      case "effort": return <Select key={key} {...props} value={query.effort}
        options={[[null, s.any], ...EFFORTS.map((id) => [id, s.upTo(efforts.find((e) => e.id === id)?.name ?? id)] as const)]} />;
      case "storage": return <Select key={key} {...props} value={query.storage}
        options={[[null, s.any], ...STORAGES.map((id) => [id, messages.item.storages[id]] as const)]} />;
      case "minutes": return <Select key={key} {...props} value={query.minutes} options={limits(settings.minutes, (v) => s.upTo(s.minutes(v)))} />;
      case "kcal": return <Select key={key} {...props} value={query.kcal} options={limits(settings.kcals, (v) => s.upTo(`${v}kcal`))} />;
      case "protein": return <Select key={key} {...props} value={query.protein} options={limits(settings.proteins, (v) => s.atLeast(`${v}g`))} />;
      case "salt": return <Select key={key} {...props} value={query.salt} options={limits(settings.salts, (v) => s.upTo(`${v}g`))} />;
    }
  };
  // The last step of the slider is no limit
  const step = price === null ? prices.length : Math.max(0, prices.findLastIndex((amount) => amount <= price));
  const priceName = price === null ? s.any : s.upTo(messages.yen(price));

  return (
    <>
      <div className={styles.top}>
        <h2>{m.open}</h2>
        {!none && <button type="button" onClick={() => { setPrice(null); change({ ...NO_CONDITIONS, text: words }); }}>{s.clear}</button>}
        <CloseSheetButton />
      </div>
      <div className={styles.page} aria-busy={pending || saving}>
        {words && found.length > 0 && (
          <ul className={styles.found}>
            {found.slice(0, MAX_FOUND).map((dish) => (
              <li key={dish.id}>
                <Link href={`/items/${dish.id}`} scroll={false} onClick={leave}>
                  <span className={styles.picture}><MealImage src={dish.image} width={52} /></span>
                  <span><b>{dish.name}</b><span className="muted">{dish.providerName}</span></span>
                  <span>{messages.yen(dish.price)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <section role="group" aria-label={s.foods}><h3>{s.foods}</h3><div className={styles.chips}>
          {FOODS.map((kind) => chip(kind, messages.kinds[kind], query.kind.includes(kind), () => change({ kind: toggled(query.kind, kind) })))}
        </div></section>
        <section role="group" aria-label={s.fields.level}><h3>{s.fields.level}</h3><div className={styles.chips}>
          {levels.map(({ id, name }) => chip(id, name, query.level.includes(id), () => change({ level: toggled(query.level, id) })))}
        </div></section>
        <section>
          <h3 className={styles.between}><span>{s.fields.price}</span><b>{priceName}</b></h3>
          <input type="range" className={styles.price} min={0} max={prices.length} value={step} aria-label={s.fields.price} aria-valuetext={priceName}
            onChange={(e) => slide(prices[Number(e.target.value)] ?? null)} />
        </section>
        <section role="group" aria-label={s.receive}><h3>{s.receive}</h3><div className={styles.chips}>
          {WAYS.map(({ way: id, icon }) => chip(icon, id ? s.methods[id] : s.both, way === id, () => choose(id)))}
        </div>{error && <p className="error" role="alert">{error}</p>}</section>
        <details className={styles.more} open={DETAILS.some((key) => stored[key] !== null) || stored.sort !== NO_CONDITIONS.sort || undefined}>
          <summary>{m.more}</summary>
          <div className={styles.fields}>
            {DETAILS.map(detail)}
            <Select label={s.sort} value={query.sort} options={SORTS.map((id) => [id, s.sorts[id]] as const)} onPick={(sort) => change({ sort: sort ?? NO_CONDITIONS.sort })} />
          </div>
          <Link className="chip" href={allergensPath()} scroll={false} onClick={leave}>{allergens}</Link>
        </details>
        {none && !words && (
          <>
            {recent.length > 0 && (
              <section>
                <div className={styles.between}><h3>{m.recent}</h3><button type="button" className={styles.forget} onClick={() => writeRecent([])}>{m.forget}</button></div>
                <div className={styles.recent}>
                  {recent.map((word) => <button key={word} type="button" onClick={() => setText(word)}><Icon name="clock" />{word}</button>)}
                </div>
              </section>
            )}
            {liked.length > 0 && <section><h3>{m.liked}</h3><ul className={`${styles.tiles} ${styles.round}`}>{liked.map((dish) => tile(dish))}</ul></section>}
            {recommended.length > 0 && <section><h3>{m.recommended}</h3><ul className={styles.tiles}>{recommended.slice(0, SHOWN).map((dish) => tile(dish))}</ul></section>}
            {nearby.length > 0 && (
              <section>
                <h3>{s.nearby.title}</h3>
                <NearbyDishes dishes={nearby}>{(near) => <ul className={styles.tiles}>{near.map((dish) => tile(dish, dish.meters))}</ul>}</NearbyDishes>
              </section>
            )}
          </>
        )}
      </div>
      {found.length === 0 && (words || !none) && (
        <div className={styles.noMatch}>
          <p role="status">{s.noMatch}</p>
          <button type="button" className="chip" onClick={() => { setText(""); setPrice(null); change(NO_CONDITIONS); }}>{m.clearAll}</button>
        </div>
      )}
      <form className={styles.box} role="search" onSubmit={(e) => {
        e.preventDefault();
        remember();
        clearTimeout(resting.current);
        router.replace(address("/search", query));
      }}>
        <label><Icon name="search" size={22} />
          <input type="search" value={text} maxLength={TEXT_MAX} enterKeyHint="search" placeholder={m.placeholder} aria-label={m.placeholder}
            onChange={(e) => setText(e.target.value)} />
        </label>
        <button className="button" role="status" disabled={found.length === 0}>{s.showResults(found.length)}</button>
      </form>
    </>
  );
}
