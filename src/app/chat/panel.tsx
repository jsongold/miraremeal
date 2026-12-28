"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useMessages } from "@/lib/i18n/client";
import type { MealTime, Weekday } from "@/lib/types";
import { BUDGET_RANGES, type Draft } from "./conditions";
import styles from "./chat.module.css";

function Choices<T extends string>({ label, names, value, onChange, children }: {
  label: string;
  names: Record<T, string>;
  value: T;
  onChange: (value: T) => void;
  children?: React.ReactNode;
}) {
  return (
    <div className={styles.line} role="group" aria-label={label}>
      <span>{label}</span>
      <div className={styles.choices}>
        {(Object.entries(names) as [T, string][]).map(([key, name]) => (
          <button key={key} type="button" className="chip" aria-pressed={key === value} onClick={() => onChange(key)}>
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
  /** 残りが1日だけのとき。その日は外せない */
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
  excluded: string[];
  pending: boolean;
  onSearch: (draft: Draft) => void;
  onClose: () => void;
};

/** 文字を打たずに条件を作るパネル。「この条件でさがす」を押すまで、何も検索しない */
export function Panel({ initial, registered, excluded, pending, onSearch, onClose }: Props) {
  const messages = useMessages();
  const m = messages.panel;
  const { yen } = messages;
  const panel = useRef<HTMLElement>(null);
  const [draft, setDraft] = useState(initial);
  const change = (part: Partial<Draft>) => setDraft({ ...draft, ...part });
  const range = BUDGET_RANGES[draft.mode];
  const label = m.budgets[draft.mode];
  const budget = draft.budgets[draft.mode];
  const locked = draft.lunchDays.length + draft.dinnerDays.length === 1;

  useEffect(() => {
    panel.current?.querySelector("button")?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- フォーカスは開いたときに1回だけ移す
  }, []);

  return (
    <section ref={panel} className={styles.panel} aria-label={m.title}>
      <Choices label={m.mode} names={m.modes} value={draft.mode} onChange={(mode) => change({ mode })}>
        <button type="button" className={styles.close} aria-label={m.close} onClick={onClose}>
          <Icon name="down" />
        </button>
      </Choices>
      <Days meal="lunch" days={draft.lunchDays} locked={locked} onChange={(lunchDays) => change({ lunchDays })} />
      <Days meal="dinner" days={draft.dinnerDays} locked={locked} onChange={(dinnerDays) => change({ dinnerDays })} />
      <label className={styles.line}>
        <span>{label}</span>
        <span className={styles.budget}>
          {/* 範囲が変わると前の値が丸められるので、献立と商品で別の要素にする */}
          <input key={draft.mode} type="range" {...range} value={budget} aria-label={label} aria-valuetext={yen(budget)}
            onChange={(e) => change({ budgets: { ...draft.budgets, [draft.mode]: Number(e.target.value) } })} />
          <b>{yen(budget)}</b>
        </span>
      </label>
      <Choices label={m.kind} names={messages.kinds} value={draft.kind} onChange={(kind) => change({ kind })} />
      <Choices label={m.goal} names={messages.goals} value={draft.goal} onChange={(goal) => change({ goal })} />
      <div className={styles.panelFooter}>
        <Link href="/preferences">
          {m.excluded(excluded)}<u>{m.changeExcluded}</u>
        </Link>
        <button type="button" onClick={() => setDraft(registered)}>{m.reset}</button>
      </div>
      <button type="button" className="button" disabled={pending} onClick={() => onSearch(draft)}>
        <Icon name="search" />
        {m.submit}
      </button>
    </section>
  );
}
