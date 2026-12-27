"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { WEEKDAYS } from "@/lib/dates";
import { GOAL_NAMES, KIND_NAMES, yen } from "@/lib/labels";
import type { SearchConditions, Weekday } from "@/lib/types";
import { BUDGET_RANGES, type Draft } from "./conditions";
import styles from "./chat.module.css";

const MODE_NAMES: Record<SearchConditions["mode"], string> = { plan: "献立", items: "商品" };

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

function Days({ label, days, locked, onChange }: {
  label: string;
  days: Weekday[];
  /** 残りが1日だけのとき。その日は外せない */
  locked: boolean;
  onChange: (days: Weekday[]) => void;
}) {
  function toggle(day: Weekday) {
    if (!days.includes(day)) onChange([...days, day].sort((a, b) => a - b));
    else if (!locked) onChange(days.filter((d) => d !== day));
  }
  return (
    <div className={styles.line} role="group" aria-label={`${label}に食べる日`}>
      <span>{label}</span>
      <div className={styles.days}>
        {WEEKDAYS.map((name, i) => {
          const day = i as Weekday;
          const pressed = days.includes(day);
          return (
            <button key={day} type="button" className="chip" aria-label={`${name}曜`} aria-pressed={pressed}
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
  const panel = useRef<HTMLElement>(null);
  const [draft, setDraft] = useState(initial);
  const change = (part: Partial<Draft>) => setDraft({ ...draft, ...part });
  const { label, ...range } = BUDGET_RANGES[draft.mode];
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
    <section ref={panel} className={styles.panel} aria-label="操作パネル">
      <Choices label="さがす" names={MODE_NAMES} value={draft.mode} onChange={(mode) => change({ mode })}>
        <button type="button" className={styles.close} aria-label="操作パネルを閉じる" onClick={onClose}>
          <Icon name="down" />
        </button>
      </Choices>
      <Days label="昼" days={draft.lunchDays} locked={locked} onChange={(lunchDays) => change({ lunchDays })} />
      <Days label="夜" days={draft.dinnerDays} locked={locked} onChange={(dinnerDays) => change({ dinnerDays })} />
      <label className={styles.line}>
        <span>{label}</span>
        <span className={styles.budget}>
          {/* 範囲が変わると前の値が丸められるので、献立と商品で別の要素にする */}
          <input key={draft.mode} type="range" {...range} value={budget} aria-label={label} aria-valuetext={yen(budget)}
            onChange={(e) => change({ budgets: { ...draft.budgets, [draft.mode]: Number(e.target.value) } })} />
          <b>{yen(budget)}</b>
        </span>
      </label>
      <Choices label="料理" names={KIND_NAMES} value={draft.kind} onChange={(kind) => change({ kind })} />
      <Choices label="栄養" names={GOAL_NAMES} value={draft.goal} onChange={(goal) => change({ goal })} />
      <div className={styles.panelFooter}>
        <Link href="/preferences">
          除くアレルゲン: {excluded.join("、") || "なし"}<u>（変更は好みの設定から）</u>
        </Link>
        <button type="button" onClick={() => setDraft(registered)}>条件を戻す</button>
      </div>
      <button type="button" className="button" disabled={pending} onClick={() => onSearch(draft)}>
        <Icon name="search" />
        この条件でさがす
      </button>
    </section>
  );
}
