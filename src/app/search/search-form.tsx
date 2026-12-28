"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icon";
import { useMessages } from "@/lib/i18n/client";
import { EFFORTS, PANEL_METHODS } from "@/lib/options";
import { MEAL_TIMES, NO_CONDITIONS, queryString, type SearchQuery, type SearchSettings, SORTS, STORAGES } from "@/lib/search";
import type { DateString, EffortOption, LevelOption } from "@/lib/types";
import styles from "./search.module.css";

const TYPING_PAUSE = 300;
/** Conditions behind the filter toggle */
const MORE = ["effort", "minutes", "price", "method", "storage", "kcal", "protein", "salt"] as const;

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

/** Every choice changes the URL right away and reloads the list */
export function SearchForm({ query: initial, settings, dates, levels, efforts, count }: {
  query: SearchQuery;
  settings: SearchSettings;
  dates: DateString[];
  levels: LevelOption[];
  efforts: EffortOption[];
  count: number;
}) {
  const messages = useMessages();
  const m = messages.search;
  const router = useRouter();
  const [query, setQuery] = useState(initial);
  const [pending, startTransition] = useTransition();
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(typing.current), []);

  const show = (next: SearchQuery) =>
    startTransition(() => router.replace(`/search${queryString(next)}`, { scroll: false }));

  function change(part: Partial<SearchQuery>, wait = 0) {
    const next = { ...query, ...part };
    setQuery(next);
    clearTimeout(typing.current);
    if (wait) typing.current = setTimeout(() => show(next), wait);
    else show(next);
  }

  const any = [null, m.any] as const;
  const limits = (values: number[], name: (value: number) => string) =>
    [any, ...values.map((v) => [v, name(v)] as const)];
  const field = (key: (typeof MORE)[number]) => {
    const pick = (value: unknown) => change({ [key]: value ?? NO_CONDITIONS[key] });
    const props = { label: m.names[key], onPick: pick };
    switch (key) {
      case "effort":
        return <Select {...props} value={query.effort}
          options={[any, ...EFFORTS.map((id) => [id, m.upTo(efforts.find((e) => e.id === id)?.name ?? id)] as const)]} />;
      case "minutes":
        return <Select {...props} value={query.minutes} options={limits(settings.minutes, (v) => m.upTo(m.minutes(v)))} />;
      case "price":
        return <Select {...props} value={query.price} options={limits(settings.prices, (v) => m.upTo(messages.yen(v)))} />;
      case "method":
        return <Select {...props} value={query.method} options={PANEL_METHODS.map((w) => [w, m.methods[w]] as const)} />;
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
  const chosen = MORE.filter((key) => query[key] !== NO_CONDITIONS[key]).length;
  const level = levels.find(({ id }) => id === query.level);

  return (
    <form className={styles.form} role="search" aria-busy={pending} onSubmit={(e) => {
      e.preventDefault();
      change({});
    }}>
      <label className={styles.box}>
        <Icon name="search" />
        <input type="search" value={query.text} maxLength={50} placeholder={m.text} aria-label={m.text}
          onChange={(e) => change({ text: e.target.value }, TYPING_PAUSE)} />
      </label>
      <div className={styles.levels} role="group" aria-label={m.level}>
        {[{ id: null, name: m.allLevels }, ...levels].map(({ id, name }) => (
          <button key={id} type="button" aria-pressed={id === query.level} onClick={() => change({ level: id })}>{name}</button>
        ))}
      </div>
      <p className="muted">{level?.description ?? m.allNote}</p>
      <div className={styles.when}>
        <Select label={m.date} value={query.date} onPick={(date) => change({ date })}
          options={[[null, m.anyDate], ...dates.map((date) => [date, messages.date(date)] as const)]} />
        <Select label={m.meal} value={query.meal} onPick={(meal) => change({ meal })}
          options={[[null, m.anyMeal], ...MEAL_TIMES.map((meal) => [meal, messages.mealTimes[meal]] as const)]} />
      </div>
      <details className={styles.more}>
        <summary>{m.more(chosen)}<Icon name="down" size={16} /></summary>
        <div className={styles.fields}>
          {MORE.map((key) => <label key={key}><span>{m.names[key]}</span>{field(key)}</label>)}
        </div>
        {chosen > 0 && (
          <button type="button" className={styles.clear}
            onClick={() => change(Object.fromEntries(MORE.map((key) => [key, NO_CONDITIONS[key]])))}>{m.clear}</button>
        )}
      </details>
      <div className={styles.head}>
        <h2 role="status">{m.count(count)}</h2>
        <Select label={m.sort} value={query.sort} options={SORTS.map((s) => [s, m.sorts[s]] as const)}
          onPick={(sort) => change({ sort: sort ?? NO_CONDITIONS.sort })} />
      </div>
    </form>
  );
}
