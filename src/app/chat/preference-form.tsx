"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useLayoutEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icon";
import { Sheet, useCloseSheet } from "@/components/sheet";
import { mealsIn } from "@/lib/budget";
import { useMessages } from "@/lib/i18n/client";
import { GOALS, METHODS, PRIORITIES } from "@/lib/options";
import type { Preferences, Weekday } from "@/lib/types";
import { changePreferences } from "./actions";
import type { PreferenceChoices } from "./load-choices";
import styles from "./preference-form.module.css";

/** The preferences, in the order shown. /chat?change=<name> opens the picker of that one */
export const PREFERENCE_NAMES = [
  "allergens", "days", "budget", "effort", "priorities", "goal", "freshMethod", "area", "weekly",
] as const;
export type PreferenceName = (typeof PREFERENCE_NAMES)[number];
type Change = Partial<Preferences>;

const DAYS: readonly Weekday[] = [0, 1, 2, 3, 4, 5, 6];
/** Height of one amount in the budget picker, the same as in the styles */
const AMOUNT_HEIGHT = 44;

const toggle = <T,>(list: readonly T[], value: T): T[] =>
  list.includes(value) ? list.filter((item) => item !== value) : [...list, value];

/** The preferences as one list. A row opens a picker for its value, and closing the picker saves it */
export function PreferenceForm({ prefs, answered, choices, picking, onPick, onClosePicker, onClose }: {
  prefs: Preferences;
  /** Whether the allergens were ever answered */
  answered: boolean;
  choices: PreferenceChoices;
  picking: PreferenceName | null;
  onPick: (name: PreferenceName) => void;
  onClosePicker: () => void;
  onClose: () => void;
}) {
  const messages = useMessages();
  const m = messages.preferences;
  // Goes back to the stored values by itself when saving fails
  const [shown, show] = useOptimistic(prefs, (now, change: Change) => ({ ...now, ...change }));
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const section = useRef<HTMLElement>(null);
  const rows = useRef(new Map<PreferenceName, HTMLButtonElement | null>());

  // Before the picker opens, so that the focus comes back to the row
  useLayoutEffect(() => {
    if (picking) rows.current.get(picking)?.focus();
  }, [picking]);
  useEffect(() => {
    if (!document.querySelector("dialog[open]")) section.current?.focus();
  }, []);

  function save(change: Change) {
    startTransition(async () => {
      show(change);
      setError(null);
      let message: string | null;
      try {
        message = await changePreferences(change);
      } catch (thrown) {
        unstable_rethrow(thrown);
        message = messages.chat.networkError;
      }
      startTransition(() => setError(message));
    });
  }

  function valueOf(name: PreferenceName): string {
    switch (name) {
      case "allergens":
        return messages.list(choices.allergens.filter(({ id }) => shown.excludedAllergens.includes(id)).map((a) => a.name))
          || (answered ? m.noAllergens : m.notAnswered);
      case "days": return messages.days(shown);
      case "budget": return m.upTo(shown.mealBudget);
      case "effort": return choices.efforts.find(({ id }) => id === shown.maxEffort)?.name ?? "";
      case "priorities": return messages.list(shown.priorities.map((p) => m.priorityNames[p])) || m.noPriorities;
      case "goal": return messages.goals[shown.nutritionGoal];
      case "freshMethod": return m.methods[shown.freshMethod];
      case "area": return choices.areas.find(({ id }) => id === shown.areaId)?.name ?? "";
      case "weekly": return shown.suggestionsEnabled ? m.weeklyYes : m.weeklyNo;
    }
  }

  return (
    <section ref={section} className={styles.form} aria-label={m.title} tabIndex={-1}>
      <div className={styles.title}>
        <h2>{m.title}</h2>
        <button type="button" className={styles.close} aria-label={m.close} onClick={onClose}><Icon name="down" /></button>
      </div>
      <div className={`card ${styles.list}`}>
        {PREFERENCE_NAMES.filter((name) => name !== "area" || choices.areas.length > 1).map((name) => (
          <button key={name} ref={(row) => { rows.current.set(name, row); }} type="button" aria-haspopup="dialog"
            onClick={() => onPick(name)}>
            <span>{m.names[name]}</span><b>{valueOf(name)}</b>
          </button>
        ))}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <p className="muted">{m.followNote}</p>
      {picking && (
        <Sheet key={picking} compact label={m.pickerTitles[picking] ?? m.names[picking]} onClose={onClosePicker}>
          <Picker name={picking} prefs={shown} choices={choices} onSave={save} />
        </Sheet>
      )}
    </section>
  );
}

/** The control for one preference. Saves once, however it closes */
function Picker({ name, prefs, choices, onSave }: {
  name: PreferenceName; prefs: Preferences; choices: PreferenceChoices; onSave: (change: Change) => void;
}) {
  const messages = useMessages();
  const m = messages.preferences;
  const close = useCloseSheet();
  const [draft, setDraft] = useState(prefs);
  const changed = useRef<Change>({});
  const onUnmount = useRef(() => {});

  function change(part: Change) {
    setDraft((before) => ({ ...before, ...part }));
    changed.current = { ...changed.current, ...part };
    onUnmount.current = () => {
      const keys = Object.keys(changed.current) as (keyof Preferences)[];
      if (keys.some((key) => String(changed.current[key]) !== String(prefs[key]))) onSave(changed.current);
    };
  }
  // The back button, Escape and a tap outside all end here
  useEffect(() => () => onUnmount.current(), []);

  const options = <T extends string>(list: readonly (readonly [T, string])[], chosen: T, toChange: (value: T) => Change) => (
    <div className={styles.options}>
      {list.map(([value, label]) => (
        <button key={value} type="button" aria-pressed={value === chosen} onClick={() => { change(toChange(value)); close(); }}>
          {label}
        </button>
      ))}
    </div>
  );
  const chip = (key: string, label: string, pressed: boolean, part: Change) => (
    <button key={key} type="button" className="chip" aria-pressed={pressed} onClick={() => change(part)}>{label}</button>
  );
  const allergenChips = (required: boolean) => (
    <div className={styles.chips}>
      {choices.allergens.filter((allergen) => allergen.required === required).map(({ id, name: allergen }) =>
        chip(id, allergen, draft.excludedAllergens.includes(id), { excludedAllergens: toggle(draft.excludedAllergens, id) }))}
    </div>
  );

  function control() {
    switch (name) {
      case "allergens":
        return (
          <>
            {allergenChips(true)}
            <details className={styles.more}
              open={choices.allergens.some(({ id, required }) => !required && prefs.excludedAllergens.includes(id))}>
              <summary>{m.moreAllergens(choices.allergens.filter(({ required }) => !required).length)}</summary>
              {allergenChips(false)}
            </details>
          </>
        );
      case "days": return <Week draft={draft} onChange={change} />;
      case "budget":
        return <Amounts amounts={choices.budgets} chosen={draft.mealBudget} meals={mealsIn(draft)}
          onChange={(mealBudget) => change({ mealBudget })} />;
      case "priorities":
        return (
          <div className={styles.chips}>
            {PRIORITIES.map((p) =>
              chip(p, m.priorityNames[p], draft.priorities.includes(p), { priorities: toggle(draft.priorities, p) }))}
          </div>
        );
      case "effort":
        return options(choices.efforts.map((e) => [e.id, e.name]), draft.maxEffort, (maxEffort) => ({ maxEffort }));
      case "goal": return options(GOALS.map((g) => [g, messages.goals[g]]), draft.nutritionGoal, (nutritionGoal) => ({ nutritionGoal }));
      case "freshMethod":
        return options(METHODS.map((way) => [way, m.methods[way]]), draft.freshMethod, (freshMethod) => ({ freshMethod }));
      case "area": return options(choices.areas.map((a) => [a.id, a.name]), draft.areaId, (areaId) => ({ areaId }));
      case "weekly":
        return (
          <>
            <p className="muted">{m.suggestionsNote}</p>
            {options([["yes", m.weeklyYes], ["no", m.weeklyNo]], draft.suggestionsEnabled ? "yes" : "no",
              (answer) => ({ suggestionsEnabled: answer === "yes" }))}
          </>
        );
    }
  }

  return (
    <div className={styles.picker}>
      <div className={styles.title}>
        <h2>{m.pickerTitles[name] ?? m.names[name]}</h2>
        <button type="button" className={styles.done} onClick={close}>{m.done}</button>
      </div>
      {control()}
    </div>
  );
}

/** Lunch and dinner for each day of the week, laid out like a calendar. At least one stays chosen */
function Week({ draft, onChange }: { draft: Preferences; onChange: (change: Change) => void }) {
  const messages = useMessages();
  const only = mealsIn(draft) === 1;
  return (
    <div className={styles.week}>
      <div aria-hidden="true">{DAYS.map((day) => <span key={day}>{messages.weekdays[day]}</span>)}</div>
      {(["lunch", "dinner"] as const).map((meal) => {
        const key = meal === "lunch" ? "lunchDays" : "dinnerDays";
        return (
          <div key={meal} role="group" aria-label={messages.preferences.daysFor(meal)}>
            {DAYS.map((day) => {
              const pressed = draft[key].includes(day);
              const locked = pressed && only;
              return (
                <button key={day} type="button" aria-pressed={pressed} aria-disabled={locked}
                  aria-label={`${messages.weekdayNames[day]} ${messages.mealTimes[meal]}`}
                  onClick={() => { if (!locked) onChange({ [key]: toggle(draft[key], day).sort((a, b) => a - b) }); }}>
                  {messages.mealTimes[meal]}
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

/** A wheel of amounts. The one in the middle is chosen, by scrolling, tapping or the arrow keys */
function Amounts({ amounts, chosen, meals, onChange }: {
  amounts: number[]; chosen: number; meals: number; onChange: (amount: number) => void;
}) {
  const messages = useMessages();
  const m = messages.preferences;
  const wheel = useRef<HTMLDivElement>(null);
  const index = Math.max(0, amounts.findLastIndex((amount) => amount <= chosen));
  useLayoutEffect(() => {
    // Not while the user scrolls: then the wheel is already nearest to the chosen amount
    const element = wheel.current!;
    if (Math.round(element.scrollTop / AMOUNT_HEIGHT) !== index) element.scrollTop = index * AMOUNT_HEIGHT;
  }, [index]);
  return (
    <>
      <div className={styles.wheel}>
        <div ref={wheel} role="radiogroup" aria-label={m.names.budget} onScroll={(e) => {
          const next = Math.min(amounts.length - 1, Math.max(0, Math.round(e.currentTarget.scrollTop / AMOUNT_HEIGHT)));
          if (next !== index) onChange(amounts[next]!);
        }}>
          {amounts.map((amount, i) => (
            <label key={amount}>
              <input type="radio" name="budget" checked={i === index} onChange={() => onChange(amount)} />
              {messages.yen(amount)}
            </label>
          ))}
        </div>
      </div>
      <p className={styles.each} role="status">{m.atMost(meals, amounts[index]! * meals)}</p>
    </>
  );
}
