"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useMessages } from "@/lib/i18n/client";
import { GOALS, PANEL_METHODS, PRIORITIES } from "@/lib/options";
import type { PanelSettings } from "@/lib/settings";
import type { EffortOption, MealTime, Weekday } from "@/lib/types";
import { type Draft, toConditions } from "./conditions";
import styles from "./chat.module.css";

function Choices<T extends string>({ label, options, isChosen, onPick, children }: {
  label: string;
  options: readonly (readonly [T, string])[];
  isChosen: (option: T) => boolean;
  onPick: (option: T) => void;
  children?: React.ReactNode;
}) {
  return (
    <div className={styles.line} role="group" aria-label={label}>
      <span>{label}</span>
      <div className={styles.choices}>
        {options.map(([key, name]) => (
          <button key={key} type="button" className="chip" aria-pressed={isChosen(key)} onClick={() => onPick(key)}>
            {name}
          </button>
        ))}
        {children}
      </div>
    </div>
  );
}

function Days({ meal, days, locked, onChange }: {
  meal: MealTime;
  days: Weekday[];
  /** True when only one day is left. That day cannot be removed */
  locked: boolean;
  onChange: (days: Weekday[]) => void;
}) {
  const m = useMessages();
  function toggle(day: Weekday) {
    if (!days.includes(day)) onChange([...days, day].sort((a, b) => a - b));
    else if (!locked) onChange(days.filter((d) => d !== day));
  }
  return (
    <div className={styles.line} role="group" aria-label={m.panel.daysFor(meal)}>
      <span>{m.mealTimes[meal]}</span>
      <div className={styles.days}>
        {m.weekdayButtons.map((name, i) => {
          const day = i as Weekday;
          const pressed = days.includes(day);
          return (
            <button key={day} type="button" className="chip" aria-label={m.weekdayNames[day]} aria-pressed={pressed}
              aria-disabled={pressed && locked} onClick={() => toggle(day)}>
              {name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

type Props = {
  initial: Draft;
  registered: Draft;
  settings: PanelSettings;
  efforts: EffortOption[];
  excluded: string[];
  pending: boolean;
  onSearch: (draft: Draft) => void;
  onChangePreferences: (first: "allergens" | null) => void;
  onClose: () => void;
};

type Field = PanelSettings["fields"][number];
const MODES = ["plan", "items"] as const;

/** Whether it differs from the saved preferences. Conditions that are never hidden do not need checking */
function isChanged(field: Field, draft: Draft, registered: Draft): boolean {
  switch (field) {
    case "days":
      return String([draft.lunchDays, draft.dinnerDays]) !== String([registered.lunchDays, registered.dinnerDays]);
    case "budget": return toConditions(draft).budget !== registered.budgets[draft.mode];
    case "priorities": return String(draft.priorities) !== String(registered.priorities);
    case "effort": return draft.maxEffort !== registered.maxEffort;
    default: return draft[field] !== registered[field];
  }
}

/** Builds conditions without typing. Nothing is searched until the search button is pressed */
export function Panel({ initial, registered, settings, efforts, excluded, pending, onSearch, onChangePreferences, onClose }: Props) {
  const messages = useMessages();
  const m = messages.panel;
  const { yen } = messages;
  const panel = useRef<HTMLElement>(null);
  const [draft, setDraft] = useState(initial);
  const change = (part: Partial<Draft>) => setDraft({ ...draft, ...part });
  const range = settings.budgets[draft.mode];
  const label = m.budgets[draft.mode];
  const budget = draft.budgets[draft.mode];
  const locked = draft.lunchDays.length + draft.dinnerDays.length === 1;

  // Open the hidden conditions if any of them has been changed
  const [more, setMore] = useState(() => settings.moreFields.some((field) => isChanged(field, initial, registered)));

  useEffect(() => {
    panel.current?.querySelector("button")?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- move the focus only once, when opened
  }, []);

  const names: Record<Field, string> = {
    days: m.days, budget: label, priorities: m.priorities, effort: m.effort, kind: m.kind, goal: m.goal, method: m.method,
  };
  const moreNames = settings.moreFields.map((field) => names[field]);

  function show(field: Field) {
    switch (field) {
      case "days":
        return (
          <Fragment key={field}>
            <Days meal="lunch" days={draft.lunchDays} locked={locked} onChange={(lunchDays) => change({ lunchDays })} />
            <Days meal="dinner" days={draft.dinnerDays} locked={locked} onChange={(dinnerDays) => change({ dinnerDays })} />
          </Fragment>
        );
      case "budget":
        return (
          <label key={field} className={styles.line}>
            <span>{label}</span>
            <span className={styles.budget}>
              {/* Separate elements for plans and items, because changing the range would clamp the previous value */}
              <input key={draft.mode} type="range" {...range} value={budget} aria-label={label} aria-valuetext={yen(budget)}
                onChange={(e) => change({ budgets: { ...draft.budgets, [draft.mode]: Number(e.target.value) } })} />
              <b>{yen(budget)}</b>
            </span>
          </label>
        );
      case "priorities":
        return (
          <Choices key={field} label={names[field]} options={PRIORITIES.map((p) => [p, m.priorityNames[p]])}
            isChosen={(p) => draft.priorities.includes(p)}
            onPick={(picked) => change({
              priorities: PRIORITIES.filter((p) => draft.priorities.includes(p) !== (p === picked)),
            })} />
        );
      case "effort":
        return (
          <Choices key={field} label={names[field]} options={efforts.map(({ id, name }) => [id, name])}
            isChosen={(id) => id === draft.maxEffort} onPick={(maxEffort) => change({ maxEffort })} />
        );
      case "kind":
        return (
          <Choices key={field} label={names[field]} options={settings.kinds.map((k) => [k, messages.kinds[k]])}
            isChosen={(k) => k === draft.kind} onPick={(kind) => change({ kind })} />
        );
      case "goal":
        return (
          <Choices key={field} label={names[field]} options={GOALS.map((g) => [g, messages.goals[g]])}
            isChosen={(g) => g === draft.goal} onPick={(goal) => change({ goal })} />
        );
      case "method":
        return (
          <Choices key={field} label={names[field]} options={PANEL_METHODS.map((w) => [w, m.methods[w]])}
            isChosen={(w) => w === draft.method} onPick={(method) => change({ method })} />
        );
    }
  }

  return (
    <section ref={panel} className={styles.panel} aria-label={m.title}>
      <Choices label={m.mode} options={MODES.map((mode) => [mode, m.modes[mode]])}
        isChosen={(mode) => mode === draft.mode} onPick={(mode) => change({ mode })}>
        <button type="button" className={styles.close} aria-label={m.close} onClick={onClose}>
          <Icon name="down" />
        </button>
      </Choices>
      {settings.fields.map(show)}
      {more && settings.moreFields.map(show)}
      <p className={styles.excluded}>
        <button type="button" onClick={() => onChangePreferences("allergens")}>
          {m.excluded(excluded)}<u>{m.changeExcluded}</u>
        </button>
        <button type="button" onClick={() => onChangePreferences(null)}><u>{m.changePreferences}</u></button>
      </p>
      <div className={styles.panelFooter}>
        {settings.moreFields.length > 0 && (
          <button type="button" aria-expanded={more} onClick={() => setMore(!more)}>
            {more ? m.less(moreNames) : m.more(moreNames)}
          </button>
        )}
        <button type="button" onClick={() => setDraft(registered)}>{m.reset}</button>
      </div>
      <div className={styles.submit}>
        <button type="button" className="button" disabled={pending} onClick={() => onSearch(draft)}>
          <Icon name="search" />
          {m.submit}
        </button>
      </div>
    </section>
  );
}
