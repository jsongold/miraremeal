"use client";

import { useActionState } from "react";
import { useMessages } from "@/lib/i18n/client";
import { GOALS, METHODS, PRIORITIES } from "@/lib/options";
import type { Allergen, Area, EffortOption, Preferences } from "@/lib/types";
import { submitPreferences } from "./actions";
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

const toOption = ({ id, name }: { id: string; name: string }) => ({ value: id, label: name });

/** 好みの入力。first は、使い始めるときに Chat の中で聞く場合 */
export function PreferencesForm({ first, initial, budgets, areas, allergens, efforts }: {
  first: boolean;
  initial: Preferences;
  budgets: number[];
  efforts: EffortOption[];
  areas: Area[];
  allergens: Allergen[];
}) {
  const messages = useMessages();
  const m = messages.preferences;
  const days = messages.weekdayButtons.map((label, value) => ({ value, label }));
  const [error, action, pending] = useActionState(submitPreferences, null);
  const excluded = initial.excludedAllergens;
  const recommended = allergens.filter(({ required }) => !required);
  const daysError = error === "noDays" ? "preferences-error" : undefined;

  return (
    // React は送信のあとにフォームを初期値へ戻す。エラーのときに選んだ内容が消えるので、止める
    <form className="card" action={action} onReset={(event) => event.preventDefault()}
      aria-labelledby={first ? "preferences-title" : undefined}>
      {first && <h2 id="preferences-title" className={styles.cardTitle}>{m.cardTitle}</h2>}
      <fieldset className={styles.group} aria-describedby={daysError}>
        <legend className="muted">{m.lunchDays}</legend>
        <div className={styles.days}>
          <Chips type="checkbox" name="lunchDays" options={days} selected={initial.lunchDays} />
        </div>
      </fieldset>
      <fieldset className={styles.group} aria-describedby={daysError}>
        <legend className="muted">{m.dinnerDays}</legend>
        <div className={styles.days}>
          <Chips type="checkbox" name="dinnerDays" options={days} selected={initial.dinnerDays} />
        </div>
      </fieldset>
      <fieldset className={styles.group}>
        <legend className="muted">{m.budget}</legend>
        <div className={styles.chips}>
          <Chips type="radio" name="budget" selected={[initial.weeklyBudget]}
            options={budgets.map((value) => ({ value, label: messages.yen(value) }))} />
        </div>
      </fieldset>
      <fieldset className={styles.group}>
        <legend className="muted">{m.effort}</legend>
        <div className={styles.chips}>
          <Chips type="radio" name="maxEffort" selected={[initial.maxEffort]} options={efforts.map(toOption)} />
        </div>
      </fieldset>
      <fieldset className={styles.group}>
        <legend className="muted">{m.priorities}</legend>
        <div className={styles.chips}>
          <Chips type="checkbox" name="priorities" selected={initial.priorities}
            options={PRIORITIES.map((value) => ({ value, label: m.priorityNames[value] }))} />
        </div>
      </fieldset>
      <fieldset className={styles.group}>
        <legend className="muted">{m.allergens}</legend>
        <div className={styles.chips}>
          <Chips type="checkbox" name="allergens" selected={excluded}
            options={allergens.filter(({ required }) => required).map(toOption)} />
        </div>
        {/* 選んだものが隠れたままにならないように、あれば開いておく */}
        <details className={styles.more} open={recommended.some(({ id }) => excluded.includes(id))}>
          <summary>{m.moreAllergens(recommended.length)}</summary>
          <div className={styles.chips}>
            <Chips type="checkbox" name="allergens" selected={excluded} options={recommended.map(toOption)} />
          </div>
        </details>
      </fieldset>
      <fieldset className={styles.group}>
        <legend className="muted">{m.goal}</legend>
        <div className={styles.chips}>
          <Chips type="radio" name="goal" selected={[initial.nutritionGoal]}
            options={GOALS.map((value) => ({ value, label: messages.goals[value] }))} />
        </div>
      </fieldset>
      <fieldset className={styles.group}>
        <legend className="muted">{m.area}</legend>
        <div className={styles.chips}>
          <Chips type="radio" name="area" selected={[initial.areaId]} options={areas.map(toOption)} />
        </div>
      </fieldset>
      <fieldset className={styles.group}>
        <legend className="muted">{m.freshMethod}</legend>
        <div className={styles.chips}>
          <Chips type="radio" name="freshMethod" selected={[initial.freshMethod]}
            options={METHODS.map((value) => ({ value, label: m.methods[value] }))} />
        </div>
      </fieldset>
      <div className={styles.group}>
        <label className={styles.suggestions}>
          <input type="checkbox" name="suggestionsEnabled" defaultChecked={initial.suggestionsEnabled}
            aria-describedby="suggestions-note" />
          {m.suggestions}
        </label>
        <p className={`muted ${styles.suggestionsNote}`} id="suggestions-note">
          {m.suggestionsNote}
        </p>
      </div>
      <div className={styles.submit}>
        {error && <p className="error" id="preferences-error" role="alert">{m[error]}</p>}
        <button className="button" disabled={pending}>{first ? m.submit : m.save}</button>
      </div>
    </form>
  );
}
