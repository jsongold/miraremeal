"use client";

import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icon";
import { useMessages } from "@/lib/i18n/client";
import { EFFORTS, PANEL_METHODS } from "@/lib/options";
import { FOODS, NO_CONDITIONS, queryString, type SearchQuery, type SearchSettings, SORTS, STORAGES } from "@/lib/search";
import type { EffortOption, LevelOption } from "@/lib/types";
import styles from "./search.module.css";

const TYPING_PAUSE = 300;
const FIELDS = ["level", "price", "text", "more"] as const;
/** Conditions behind the last field */
const MORE = ["effort", "minutes", "method", "storage", "kcal", "protein", "salt"] as const;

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

/** Food types in one row, and the other conditions behind +. Every choice changes the URL right away and reloads the list */
export function SearchPanel({ query: stored, settings, levels, efforts, count, children }: {
  query: SearchQuery;
  settings: SearchSettings;
  levels: LevelOption[];
  efforts: EffortOption[];
  count: number;
  /** The allergens and the picked dishes, below the conditions */
  children: React.ReactNode;
}) {
  const messages = useMessages();
  const m = messages.search;
  const router = useRouter();
  const [query, show] = useOptimistic(stored);
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  /** The one field shown on a small screen */
  const [field, setField] = useState<(typeof FIELDS)[number]>("level");
  const text = useRef<HTMLInputElement>(null);
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(typing.current), []);
  // The filters can also be removed from the list
  useEffect(() => {
    if (text.current && document.activeElement !== text.current) text.current.value = stored.text;
  }, [stored.text]);

  function change(part: Partial<SearchQuery>) {
    clearTimeout(typing.current);
    const next = { ...query, text: text.current?.value ?? query.text, ...part };
    startTransition(() => {
      show(next);
      router.replace(`/search${queryString(next)}`, { scroll: false });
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
  const moreInUse = MORE.filter((key) => query[key] !== NO_CONDITIONS[key]).length;
  const inUse = moreInUse + Number(query.level.length > 0) + Number(query.price !== null) + Number(query.text !== "");

  return (
    <section className={styles.panel} aria-label={m.filters} aria-busy={pending}>
      <p role="status" className={styles.hidden}>{m.count(count)}</p>
      {open && (
        <form id="fields" className={styles.fields} role="search" onSubmit={(e) => {
          e.preventDefault();
          change({});
        }}>
          <div className={styles.tabs}>
            {FIELDS.map((name) => (
              <button key={name} type="button" aria-pressed={name === field} onClick={() => setField(name)}>{m.fields[name]}</button>
            ))}
          </div>
          <div data-shown={field === "level" || undefined} role="group" aria-label={m.fields.level}>
            <span>{m.fields.level}</span>
            <div className={styles.choices}>
              {levels.map(({ id, name }) => (
                <button key={id} type="button" className="chip" aria-pressed={query.level.includes(id)}
                  onClick={() => change({ level: toggled(query.level, id) })}>{name}</button>
              ))}
            </div>
          </div>
          <div data-shown={field === "price" || undefined} role="group" aria-label={m.fields.price}>
            <span>{m.fields.price}</span>
            <div className={styles.choices}>
              {[null, ...settings.prices].map((price) => (
                <button key={price} type="button" className="chip" aria-pressed={price === query.price}
                  onClick={() => change({ price })}>{price === null ? m.any : messages.yen(price)}</button>
              ))}
            </div>
          </div>
          <div data-shown={field === "text" || undefined}>
            <label className={styles.box}>
              <Icon name="search" />
              <input ref={text} type="search" defaultValue={query.text} maxLength={50} placeholder={m.fields.text} aria-label={m.fields.text}
                onChange={() => {
                  clearTimeout(typing.current);
                  typing.current = setTimeout(() => change({}), TYPING_PAUSE);
                }} />
            </label>
          </div>
          <details data-shown={field === "more" || undefined} open={field === "more"}
            onToggle={(e) => { if (e.currentTarget.open) setField("more"); else if (field === "more") setField("level"); }}>
            <summary>{m.fields.more}{moreInUse > 0 && `（${moreInUse}）`}<Icon name="down" size={16} /></summary>
            <div className={styles.selects}>
              <label><span>{m.sort}</span><Select label={m.sort} value={query.sort} options={SORTS.map((s) => [s, m.sorts[s]] as const)}
                onPick={(sort) => change({ sort: sort ?? NO_CONDITIONS.sort })} /></label>
              {MORE.map((key) => <label key={key}><span>{m.names[key]}</span>{select(key)}</label>)}
            </div>
          </details>
        </form>
      )}
      <div className={styles.row}>
        <div className={styles.foods} role="group" aria-label={m.foods}>
          {FOODS.map((kind) => (
            <button key={kind} type="button" className="chip" aria-pressed={query.kind.includes(kind)}
              onClick={() => change({ kind: toggled(query.kind, kind) })}>{messages.kinds[kind]}</button>
          ))}
        </div>
        <button type="button" className={styles.expand} aria-expanded={open} aria-controls={open ? "fields" : undefined}
          aria-label={open ? m.shut : m.open(inUse)} data-used={(!open && inUse) || undefined} onClick={() => setOpen(!open)}>
          <Icon name={open ? "down" : "add"} />
        </button>
      </div>
      {children}
    </section>
  );
}
