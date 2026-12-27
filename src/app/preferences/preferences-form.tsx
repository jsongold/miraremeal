"use client";

import { useActionState } from "react";
import { WEEKDAYS } from "@/lib/dates";
import { GOAL_NAMES, yen } from "@/lib/labels";
import type { Allergen, Area, Preferences } from "@/lib/types";
import { submitPreferences } from "./actions";
import { BUDGETS } from "./budgets";
import styles from "./preferences.module.css";

type Option = { value: string | number; label: string };

function Chips({ type, name, options, selected }: {
  type: "checkbox" | "radio";
  name: string;
  options: Option[];
  selected: readonly (string | number)[];
}) {
  return options.map(({ value, label }) => (
    <label key={value} className="chip">
      <input type={type} name={name} value={value} defaultChecked={selected.includes(value)} />
      {label}
    </label>
  ));
}

const DAYS = WEEKDAYS.map((label, value) => ({ value, label }));
const toOption = ({ id, name }: { id: string; name: string }) => ({ value: id, label: name });

export function PreferencesForm({ initial, areas, allergens }: {
  initial: Preferences;
  areas: Area[];
  allergens: Allergen[];
}) {
  const [error, action, pending] = useActionState(submitPreferences, null);
  const excluded = initial.excludedAllergens;
  const recommended = allergens.filter(({ required }) => !required);
  const daysError = error?.field === "days" ? "preferences-error" : undefined;

  return (
    // React は送信のあとにフォームを初期値へ戻す。エラーのときに選んだ内容が消えるので、止める
    <form className="card" action={action} onReset={(event) => event.preventDefault()}>
      <fieldset className={styles.group} aria-describedby={daysError}>
        <legend className="muted">食べる日（昼）</legend>
        <div className={styles.days}>
          <Chips type="checkbox" name="lunchDays" options={DAYS} selected={initial.lunchDays} />
        </div>
      </fieldset>
      <fieldset className={styles.group} aria-describedby={daysError}>
        <legend className="muted">食べる日（夜）</legend>
        <div className={styles.days}>
          <Chips type="checkbox" name="dinnerDays" options={DAYS} selected={initial.dinnerDays} />
        </div>
      </fieldset>
      <fieldset className={styles.group}>
        <legend className="muted">1週間の予算</legend>
        <div className={styles.chips}>
          <Chips type="radio" name="budget" selected={[initial.weeklyBudget]}
            options={BUDGETS.map((value) => ({ value, label: yen(value) }))} />
        </div>
      </fieldset>
      <fieldset className={styles.group}>
        <legend className="muted">除くアレルゲン</legend>
        <div className={styles.chips}>
          <Chips type="checkbox" name="allergens" selected={excluded}
            options={allergens.filter(({ required }) => required).map(toOption)} />
        </div>
        {/* 選んだものが隠れたままにならないように、あれば開いておく */}
        <details className={styles.more} open={recommended.some(({ id }) => excluded.includes(id))}>
          <summary>ほかの{recommended.length}品目</summary>
          <div className={styles.chips}>
            <Chips type="checkbox" name="allergens" selected={excluded} options={recommended.map(toOption)} />
          </div>
        </details>
      </fieldset>
      <fieldset className={styles.group}>
        <legend className="muted">栄養の目標</legend>
        <div className={styles.chips}>
          <Chips type="radio" name="goal" selected={[initial.nutritionGoal]}
            options={Object.entries(GOAL_NAMES).map(([value, label]) => ({ value, label }))} />
        </div>
      </fieldset>
      <fieldset className={styles.group}>
        <legend className="muted">受け取るエリア</legend>
        <div className={styles.chips}>
          <Chips type="radio" name="area" selected={[initial.areaId]} options={areas.map(toOption)} />
        </div>
      </fieldset>
      <div className={styles.group}>
        <label className={styles.suggestions}>
          <input type="checkbox" name="suggestionsEnabled" defaultChecked={initial.suggestionsEnabled}
            aria-describedby="suggestions-note" />
          毎週のおすすめをチャットに出す
        </label>
        <p className={`muted ${styles.suggestionsNote}`} id="suggestions-note">
          好みに合わせて1週間分の食事を提案し、そのまま購入へ進める機能です。いつでも止められます。
        </p>
      </div>
      <div className={styles.submit}>
        {error && <p className="error" id="preferences-error" role="alert">{error.message}</p>}
        <button className="button" disabled={pending}>この好みではじめる</button>
      </div>
    </form>
  );
}
