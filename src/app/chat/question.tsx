"use client";

import { useMessages } from "@/lib/i18n/client";
import type { Messages } from "@/lib/i18n/messages";
import { GOALS, METHODS, PRIORITIES } from "@/lib/options";
import type { Preferences, Weekday } from "@/lib/types";
import styles from "./chat.module.css";
import type { PreferenceChoices } from "./load-choices";

/** Preference questions, asked one at a time */
export const STEPS = [
  "allergens", "days", "budget", "effort", "priorities", "goal", "freshMethod", "area", "weekly",
] as const;
export type Step = (typeof STEPS)[number];
const DAYS: readonly Weekday[] = [0, 1, 2, 3, 4, 5, 6];

function toggle<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

export function Bubble({ children }: { children: React.ReactNode }) {
  const you = useMessages().chat.you;
  return <p><span className={styles.hidden}>{you}: </span>{children}</p>;
}

/** The name of the chosen answer */
export function answerTo(step: Step, prefs: Preferences, { areas, efforts, allergens }: PreferenceChoices, m: Messages): string {
  switch (step) {
    case "days": return m.days(prefs);
    case "budget": return m.yen(prefs.weeklyBudget);
    case "area": return areas.find(({ id }) => id === prefs.areaId)?.name ?? "";
    case "effort": return efforts.find(({ id }) => id === prefs.maxEffort)?.name ?? "";
    case "allergens":
      return m.list(allergens.filter(({ id }) => prefs.excludedAllergens.includes(id)).map(({ name }) => name))
        || m.preferences.noAllergens;
    case "priorities": return m.list(prefs.priorities.map((p) => m.preferences.priorityNames[p])) || m.preferences.noPriorities;
    case "goal": return m.goals[prefs.nutritionGoal];
    case "freshMethod": return m.preferences.methods[prefs.freshMethod];
    case "weekly": return prefs.suggestionsEnabled ? m.preferences.weeklyYes : m.preferences.weeklyNo;
  }
}

/** Answer buttons. Questions with several answers have a Next button, the others are answered by one press */
export function Answers({ step, prefs, choices: { budgets, areas, allergens, efforts }, submitLabel, onChange, onAnswer }: {
  step: Step;
  prefs: Preferences;
  choices: PreferenceChoices;
  submitLabel: string;
  onChange: (change: Partial<Preferences>) => void;
  onAnswer: (change: Partial<Preferences>) => void;
}) {
  const messages = useMessages();
  const m = messages.preferences;
  const chip = (key: string | number, label: string, onClick: () => void, pressed?: boolean, name?: string) => (
    <button key={key} type="button" className="chip" aria-pressed={pressed} aria-label={name} onClick={onClick}>{label}</button>
  );
  const allergenChips = (required: boolean) =>
    allergens.filter((allergen) => allergen.required === required).map(({ id, name }) =>
      chip(id, name, () => onChange({ excludedAllergens: toggle(prefs.excludedAllergens, id) }),
        prefs.excludedAllergens.includes(id)));
  const submit = (label: string, change: Partial<Preferences>, disabled = false) => (
    <button type="button" className={styles.next} disabled={disabled} onClick={() => onAnswer(change)}>{label}</button>
  );
  const replies = (children: React.ReactNode) => <div className={styles.replies}>{children}</div>;

  switch (step) {
    case "days":
      return (
        <>
          {(["lunch", "dinner"] as const).map((meal) => {
            const key = meal === "lunch" ? "lunchDays" : "dinnerDays";
            return (
              <div key={meal} className={styles.meal} role="group" aria-label={messages.panel.daysFor(meal)}>
                <span className="muted" aria-hidden="true">{messages.mealTimes[meal]}</span>
                <div className={styles.days}>
                  {DAYS.map((day) => chip(day, messages.weekdayButtons[day]!,
                    () => onChange({ [key]: toggle(prefs[key], day) }), prefs[key].includes(day), messages.weekdayNames[day]))}
                </div>
              </div>
            );
          })}
          {submit(submitLabel, { lunchDays: prefs.lunchDays, dinnerDays: prefs.dinnerDays },
            prefs.lunchDays.length + prefs.dinnerDays.length === 0)}
        </>
      );
    case "allergens":
      return (
        <>
          {replies(allergenChips(true))}
          <details className={styles.more}>
            <summary>{m.moreAllergens(allergens.filter(({ required }) => !required).length)}</summary>
            {replies(allergenChips(false))}
          </details>
          {submit(prefs.excludedAllergens.length ? submitLabel : m.noAllergens, { excludedAllergens: prefs.excludedAllergens })}
        </>
      );
    case "priorities":
      return (
        <>
          {replies(PRIORITIES.map((p) => chip(p, m.priorityNames[p],
            () => onChange({ priorities: toggle(prefs.priorities, p) }), prefs.priorities.includes(p))))}
          {submit(prefs.priorities.length ? submitLabel : m.noPriorities, { priorities: prefs.priorities })}
        </>
      );
    case "budget":
      return replies(budgets.map((value) => chip(value, messages.yen(value), () => onAnswer({ weeklyBudget: value }))));
    case "area":
      return replies(areas.map(({ id, name }) => chip(id, name, () => onAnswer({ areaId: id }))));
    case "effort":
      return replies(efforts.map(({ id, name }) => chip(id, name, () => onAnswer({ maxEffort: id }))));
    case "goal":
      return replies(GOALS.map((goal) => chip(goal, messages.goals[goal], () => onAnswer({ nutritionGoal: goal }))));
    case "freshMethod":
      return replies(METHODS.map((way) => chip(way, m.methods[way], () => onAnswer({ freshMethod: way }))));
    case "weekly":
      return replies([
        chip("yes", m.weeklyYes, () => onAnswer({ suggestionsEnabled: true })),
        chip("no", m.weeklyNo, () => onAnswer({ suggestionsEnabled: false })),
      ]);
  }
}
