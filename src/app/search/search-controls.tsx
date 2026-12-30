"use client";

import Image from "next/image";
import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { changePreferences } from "@/app/chat/actions";
import { Icon } from "@/components/icon";
import { Sheet, useCloseSheet } from "@/components/sheet";
import { useMessages } from "@/lib/i18n/client";
import { EFFORTS } from "@/lib/options";
import { FOOD_PICTURES } from "@/lib/pictures";
import { FOODS, NO_CONDITIONS, queryString, type SearchQuery, type SearchSettings, SORTS, STORAGES } from "@/lib/search";
import type { EffortOption, LevelOption, Method } from "@/lib/types";
import styles from "./search.module.css";

/** Conditions behind the filter button */
const MORE = ["effort", "minutes", "storage", "kcal", "protein", "salt"] as const;
const WAYS = [{ way: null, icon: "dish" }, { way: "delivery", icon: "truck" }, { way: "pickup", icon: "shop" }] as const;

function Select<T extends string | number>({ label, value, options, onPick }: {
  label: string;
  value: T | null;
  options: readonly (readonly [T | null, string])[];
  onPick: (value: T | null) => void;
}) {
  return (
    <select aria-label={label} value={String(value ?? "")}
      onChange={(e) => onPick(options.find(([v]) => String(v ?? "") === e.target.value)?.[0] ?? null)}>
      {options.map(([v, name]) => <option key={String(v)} value={String(v ?? "")}>{name}</option>)}
    </select>
  );
}

function CloseWithCount({ label }: { label: string }) {
  return <button type="button" className="button" onClick={useCloseSheet()}>{label}</button>;
}

/** How to receive, the kinds of food, and the filters. Every choice changes the list right away */
export function SearchControls({ query: stored, receive, settings, prices, levels, efforts, count, children }: {
  query: SearchQuery;
  /** Saved, and used in Chat and Orders too. None means both are fine */
  receive: Method[];
  settings: SearchSettings;
  /** Limits for the price of one meal */
  prices: number[];
  levels: LevelOption[];
  efforts: EffortOption[];
  count: number;
  /** The allergens, among the filters */
  children: React.ReactNode;
}) {
  const messages = useMessages();
  const m = messages.search;
  const router = useRouter();
  const [query, show] = useOptimistic(stored);
  const [way, showWay] = useOptimistic<Method | null>(receive.length === 1 ? receive[0]! : null);
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Other conditions start from the top of the list
  const top = useRef<HTMLDivElement>(null);
  const conditions = `${queryString(stored)} ${receive}`;
  const shown = useRef(conditions);
  useEffect(() => {
    if (shown.current !== conditions) top.current?.closest("main")?.scrollTo(0, 0);
    shown.current = conditions;
  }, [conditions]);

  function change(part: Partial<SearchQuery>) {
    const next = { ...query, ...part };
    startTransition(() => {
      show(next);
      router.replace(`/search${queryString(next)}`, { scroll: false });
    });
  }

  function receiveBy(next: Method | null) {
    startTransition(async () => {
      showWay(next);
      let message: string | null;
      try {
        message = await changePreferences({ receive: next ? [next] : [] });
      } catch (thrown) {
        unstable_rethrow(thrown);
        message = messages.chat.networkError;
      }
      startTransition(() => setError(message));
    });
  }

  const toggled = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
  const any = [null, m.any] as const;
  const limits = (values: number[], name: (value: number) => string) =>
    [any, ...values.map((v) => [v, name(v)] as const)];
  const select = (key: (typeof MORE)[number]) => {
    const pick = (value: unknown) => change({ [key]: value ?? NO_CONDITIONS[key] });
    const props = { label: m.names[key], onPick: pick };
    switch (key) {
      case "effort":
        return <Select {...props} value={query.effort}
          options={[any, ...EFFORTS.map((id) => [id, m.upTo(efforts.find((e) => e.id === id)?.name ?? id)] as const)]} />;
      case "minutes":
        return <Select {...props} value={query.minutes} options={limits(settings.minutes, (v) => m.upTo(m.minutes(v)))} />;
      case "storage":
        return <Select {...props} value={query.storage}
          options={[any, ...STORAGES.map((s) => [s, messages.item.storages[s]] as const)]} />;
      case "kcal":
        return <Select {...props} value={query.kcal} options={limits(settings.kcals, (v) => m.upTo(`${v}kcal`))} />;
      case "protein":
        return <Select {...props} value={query.protein} options={limits(settings.proteins, (v) => m.atLeast(`${v}g`))} />;
      case "salt":
        return <Select {...props} value={query.salt} options={limits(settings.salts, (v) => m.upTo(`${v}g`))} />;
    }
  };
  const inUse = MORE.filter((key) => query[key] !== NO_CONDITIONS[key]).length
    + Number(query.price !== null) + Number(query.sort !== NO_CONDITIONS.sort);

  return (
    <div ref={top} className={styles.controls} aria-busy={pending}>
      <p role="status" className={styles.hidden}>{m.count(count)}</p>
      <div className={styles.ways} role="group" aria-label={m.receive}>
        {WAYS.map(({ way: id, icon }) => (
          <button key={icon} type="button" aria-pressed={way === id} onClick={() => receiveBy(id)}>
            <Icon name={icon} size={22} />{id ? m.methods[id] : m.both}
          </button>
        ))}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className={styles.foods} role="group" aria-label={m.foods}>
        {FOODS.map((kind) => (
          <button key={kind} type="button" aria-pressed={query.kind.includes(kind)} onClick={() => change({ kind: toggled(query.kind, kind) })}>
            <span><Image src={FOOD_PICTURES[kind]} alt="" width={60} height={43} /></span>{messages.kinds[kind]}
          </button>
        ))}
      </div>
      <div className={styles.filters} role="group" aria-label={m.filters}>
        {queryString(query) && <button type="button" className="chip" onClick={() => change(NO_CONDITIONS)}>{m.clear}</button>}
        {query.text && <Link className="chip" href={`/find?${new URLSearchParams({ text: query.text })}`}><Icon name="search" size={18} />{query.text}</Link>}
        <button type="button" className="chip" aria-haspopup="dialog" aria-pressed={inUse > 0} onClick={() => setOpen(true)}>
          <Icon name="filter" size={18} />{m.filters}{inUse > 0 && ` ${inUse}`}
        </button>
        {levels.map(({ id, name }) => (
          <button key={id} type="button" className="chip" aria-pressed={query.level.includes(id)}
            onClick={() => change({ level: toggled(query.level, id) })}>{name}</button>
        ))}
        {children}
      </div>
      {open && (
        <Sheet label={m.filters} compact onClose={() => setOpen(false)}>
          <div className={styles.fields}>
            <h2>{m.filters}</h2>
            <label><span>{m.sort}</span><Select label={m.sort} value={query.sort} options={SORTS.map((s) => [s, m.sorts[s]] as const)}
              onPick={(sort) => change({ sort: sort ?? NO_CONDITIONS.sort })} /></label>
            <label><span>{m.fields.price}</span><Select label={m.fields.price} value={query.price} onPick={(price) => change({ price })}
              options={limits(query.price === null || prices.includes(query.price) ? prices : [query.price, ...prices], (v) => m.upTo(messages.yen(v)))} /></label>
            {MORE.map((key) => <label key={key}><span>{m.names[key]}</span>{select(key)}</label>)}
            <CloseWithCount label={m.showResults(count)} />
          </div>
        </Sheet>
      )}
    </div>
  );
}
