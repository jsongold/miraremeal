"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icon";
import { useMessages } from "@/lib/i18n/client";
import { GOALS, METHODS, PRIORITIES } from "@/lib/options";
import type { MealTime, Preferences, Weekday } from "@/lib/types";
import { changePreferences } from "./actions";
import styles from "./chat.module.css";
import type { PreferenceChoices } from "./load-choices";

/** The preferences, in the order shown. /chat?change=<name> opens the form at that one */
export const PREFERENCE_NAMES = [
  "allergens", "days", "budget", "effort", "priorities", "goal", "freshMethod", "area", "weekly",
] as const;
export type PreferenceName = (typeof PREFERENCE_NAMES)[number];
const DAYS: readonly Weekday[] = [0, 1, 2, 3, 4, 5, 6];

const toggle = <T,>(list: readonly T[], value: T): T[] =>
  list.includes(value) ? list.filter((item) => item !== value) : [...list, value];

/** Every preference as plain controls. Each press is saved right away */
export function PreferenceForm({ prefs, choices: { budgets, areas, allergens, efforts }, first, onClose }: {
  prefs: Preferences;
  choices: PreferenceChoices;
  /** The preference to show first */
  first: PreferenceName | null;
  onClose: () => void;
}) {
  const messages = useMessages();
  const m = messages.preferences;
  const [draft, setDraft] = useState(prefs);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const start = useRef<HTMLFieldSetElement>(null);

  useEffect(() => {
    start.current?.scrollIntoView({ block: "start" });
    start.current?.focus({ preventScroll: true });
  }, []);

  function save(change: Partial<Preferences>) {
    setDraft((before) => ({ ...before, ...change }));
    setError(null);
    startTransition(async () => {
      let message: string | null;
      try {
        message = await changePreferences(change);
      } catch (thrown) {
        unstable_rethrow(thrown);
        message = messages.chat.networkError;
      }
      if (message === null) return;
      startTransition(() => {
        setError(message);
        setDraft(prefs);
      });
    });
  }

  const chip = (key: string | number, label: string, pressed: boolean, change: Partial<Preferences>, name?: string) => (
    <button key={key} type="button" className="chip" aria-pressed={pressed} aria-label={name} onClick={() => save(change)}>{label}</button>
  );
  const allergenChips = (required: boolean) =>
    allergens.filter((allergen) => allergen.required === required).map(({ id, name }) =>
      chip(id, name, draft.excludedAllergens.includes(id), { excludedAllergens: toggle(draft.excludedAllergens, id) }));
  const row = (children: React.ReactNode) => <div className={styles.replies}>{children}</div>;

  function dayChips(meal: MealTime) {
    const key = meal === "lunch" ? "lunchDays" : "dinnerDays";
    const only = draft.lunchDays.length + draft.dinnerDays.length === 1;
    return (
      <div key={meal} className={styles.meal} role="group" aria-label={messages.panel.daysFor(meal)}>
        <span className="muted" aria-hidden="true">{messages.mealTimes[meal]}</span>
        <div className={styles.days}>
          {DAYS.map((day) => {
            const pressed = draft[key].includes(day);
            // The last day cannot be removed
            return (
              <button key={day} type="button" className="chip" aria-label={messages.weekdayNames[day]} aria-pressed={pressed}
                aria-disabled={pressed && only}
                onClick={() => { if (!(pressed && only)) save({ [key]: toggle(draft[key], day).sort((a, b) => a - b) }); }}>
                {messages.weekdayButtons[day]}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  function controls(name: PreferenceName) {
    switch (name) {
      case "allergens":
        return (
          <>
            {row(allergenChips(true))}
            <details className={styles.more}
              open={allergens.some(({ id, required }) => !required && prefs.excludedAllergens.includes(id))}>
              <summary>{m.moreAllergens(allergens.filter(({ required }) => !required).length)}</summary>
              {row(allergenChips(false))}
            </details>
          </>
        );
      case "days": return (["lunch", "dinner"] as const).map(dayChips);
      case "budget": return row(budgets.map((b) => chip(b, messages.yen(b), b === draft.weeklyBudget, { weeklyBudget: b })));
      case "effort": return row(efforts.map((e) => chip(e.id, e.name, e.id === draft.maxEffort, { maxEffort: e.id })));
      case "priorities":
        return row(PRIORITIES.map((p) =>
          chip(p, m.priorityNames[p], draft.priorities.includes(p), { priorities: toggle(draft.priorities, p) })));
      case "goal": return row(GOALS.map((g) => chip(g, messages.goals[g], g === draft.nutritionGoal, { nutritionGoal: g })));
      case "freshMethod":
        return row(METHODS.map((way) => chip(way, m.methods[way], way === draft.freshMethod, { freshMethod: way })));
      case "area": return row(areas.map(({ id, name: area }) => chip(id, area, id === draft.areaId, { areaId: id })));
      case "weekly":
        return row([
          chip("yes", m.weeklyYes, draft.suggestionsEnabled, { suggestionsEnabled: true }),
          chip("no", m.weeklyNo, !draft.suggestionsEnabled, { suggestionsEnabled: false }),
        ]);
    }
  }

  return (
    <section className={styles.preferences} aria-label={m.title}>
      <div className={styles.preferencesTitle}>
        <h2>{m.title}</h2>
        <button type="button" className={styles.close} aria-label={m.close} onClick={onClose}><Icon name="down" /></button>
      </div>
      <p className="muted">{m.savedRightAway}</p>
      {error && <p className="error" role="alert">{error}</p>}
      {PREFERENCE_NAMES.filter((name) => name !== "area" || areas.length > 1).map((name) => (
        <fieldset key={name} ref={name === first ? start : undefined} tabIndex={-1}>
          <legend>{m.names[name]}</legend>
          {name === "weekly" && <p className="muted">{m.suggestionsNote}</p>}
          {controls(name)}
        </fieldset>
      ))}
    </section>
  );
}
