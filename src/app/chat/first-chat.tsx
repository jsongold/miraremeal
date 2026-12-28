"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { submitPreferences } from "@/app/preferences/actions";
import { TabBar } from "@/components/tab-bar";
import { useMessages } from "@/lib/i18n/client";
import type { Allergen, Area, EffortOption, Preferences, Weekday } from "@/lib/types";
import styles from "./chat.module.css";
import { Composer } from "./composer";
import { ChatHeader } from "./header";

type Step = "days" | "budget" | "area" | "effort" | "allergens" | "weekly";
const DAYS: readonly Weekday[] = [0, 1, 2, 3, 4, 5, 6];

function toFormData(prefs: Preferences): FormData {
  const form = new FormData();
  const add = (name: string, values: readonly (string | number)[]) =>
    values.forEach((value) => form.append(name, String(value)));
  add("lunchDays", prefs.lunchDays);
  add("dinnerDays", prefs.dinnerDays);
  add("budget", [prefs.weeklyBudget]);
  add("maxEffort", [prefs.maxEffort]);
  add("priorities", prefs.priorities);
  add("allergens", prefs.excludedAllergens);
  add("goal", [prefs.nutritionGoal]);
  add("area", [prefs.areaId]);
  add("freshMethod", [prefs.freshMethod]);
  if (prefs.suggestionsEnabled) form.append("suggestionsEnabled", "on");
  return form;
}

function toggle<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

function Bubble({ children }: { children: React.ReactNode }) {
  const you = useMessages().chat.you;
  return <p><span className={styles.hidden}>{you}: </span>{children}</p>;
}

/** はじめて開いたとき。会話の中で、献立を組むのに要ることだけを1つずつ聞く */
export function FirstChat({ initial, budgets, areas, allergens, efforts }: {
  initial: Preferences;
  budgets: number[];
  areas: Area[];
  allergens: Allergen[];
  efforts: EffortOption[];
}) {
  const messages = useMessages();
  const m = messages.first;
  const steps: Step[] = ["days", "budget", ...(areas.length > 1 ? ["area" as const] : []), "effort", "allergens", "weekly"];
  const [prefs, setPrefs] = useState(initial);
  const [aboutShown, setAboutShown] = useState(false);
  /** 会話を始めた人の言葉。null の間は、まだ始めていない */
  const [opening, setOpening] = useState<{ text: string; typed: boolean } | null>(null);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const question = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const step = steps[index];

  useEffect(() => {
    if (!opening && !aboutShown) return;
    end.current?.scrollIntoView({ block: "end" });
    question.current?.focus({ preventScroll: true });
  }, [opening, aboutShown, index, error]);

  function next(change: Partial<Preferences> = {}) {
    const updated = { ...prefs, ...change };
    setPrefs(updated);
    setError(null);
    setIndex(index + 1);
    if (index < steps.length - 1) return;
    startTransition(async () => {
      let message: string;
      try {
        const failed = await submitPreferences(null, toFormData(updated));
        if (!failed) return;
        message = messages.preferences[failed];
      } catch (thrown) {
        unstable_rethrow(thrown);
        message = messages.chat.networkError;
      }
      startTransition(() => {
        setError(message);
        setIndex(steps.length - 1);
      });
    });
  }

  function answer(of: Step): string {
    switch (of) {
      case "days": return messages.days(prefs);
      case "budget": return messages.yen(prefs.weeklyBudget);
      case "area": return areas.find(({ id }) => id === prefs.areaId)?.name ?? "";
      case "effort": return efforts.find(({ id }) => id === prefs.maxEffort)?.name ?? "";
      case "allergens":
        return messages.list(allergens.filter(({ id }) => prefs.excludedAllergens.includes(id)).map(({ name }) => name))
          || m.noAllergens;
      case "weekly": return prefs.suggestionsEnabled ? m.weeklyYes : m.weeklyNo;
    }
  }

  const choice = (key: string | number, label: string, onClick: () => void, pressed?: boolean, name?: string) => (
    <button key={key} type="button" className="chip" aria-pressed={pressed} aria-label={name} onClick={onClick}>{label}</button>
  );
  const allergenChoices = (required: boolean) =>
    allergens.filter((allergen) => allergen.required === required).map(({ id, name }) =>
      choice(id, name, () => setPrefs({ ...prefs, excludedAllergens: toggle(prefs.excludedAllergens, id) }),
        prefs.excludedAllergens.includes(id)));
  const nextButton = (label: string, disabled = false) => (
    <button type="button" className={styles.next} disabled={disabled} onClick={() => next()}>{label}</button>
  );

  function choices(of: Step) {
    switch (of) {
      case "days":
        return (
          <>
            {(["lunch", "dinner"] as const).map((meal) => {
              const key = meal === "lunch" ? "lunchDays" : "dinnerDays";
              return (
                <div key={meal} className={styles.meal} role="group" aria-label={messages.panel.daysFor(meal)}>
                  <span className="muted" aria-hidden="true">{messages.mealTimes[meal]}</span>
                  <div className={styles.days}>
                    {DAYS.map((day) => choice(day, messages.weekdayButtons[day]!,
                      () => setPrefs({ ...prefs, [key]: toggle(prefs[key], day) }),
                      prefs[key].includes(day), messages.weekdayNames[day]))}
                  </div>
                </div>
              );
            })}
            {nextButton(m.next, prefs.lunchDays.length + prefs.dinnerDays.length === 0)}
          </>
        );
      case "budget":
        return <div className={styles.replies}>{budgets.map((value) =>
          choice(value, messages.yen(value), () => next({ weeklyBudget: value })))}</div>;
      case "area":
        return <div className={styles.replies}>{areas.map(({ id, name }) =>
          choice(id, name, () => next({ areaId: id })))}</div>;
      case "effort":
        return <div className={styles.replies}>{efforts.map(({ id, name }) =>
          choice(id, name, () => next({ maxEffort: id })))}</div>;
      case "allergens":
        return (
          <>
            <div className={styles.replies}>{allergenChoices(true)}</div>
            <details className={styles.more}>
              <summary>{messages.preferences.moreAllergens(allergens.filter(({ required }) => !required).length)}</summary>
              <div className={styles.replies}>{allergenChoices(false)}</div>
            </details>
            {nextButton(prefs.excludedAllergens.length ? m.next : m.noAllergens)}
          </>
        );
      case "weekly":
        return (
          <div className={styles.replies}>
            {choice("yes", m.weeklyYes, () => next({ suggestionsEnabled: true }))}
            {choice("no", m.weeklyNo, () => next({ suggestionsEnabled: false }))}
          </div>
        );
    }
  }

  const start = (text: string, typed: boolean) => setOpening({ text, typed });

  return (
    <>
      <main className={styles.main}>
        <ChatHeader />
        <div className={styles.log} role="log" aria-label={messages.chat.log} aria-busy={pending} tabIndex={0}>
          {!opening && !aboutShown && (
            <div className={styles.greeting}>
              <h2>{m.greeting}</h2>
              <p>{m.lead}</p>
            </div>
          )}
          {aboutShown && (
            <>
              <div className={styles.entry} data-role="user"><Bubble>{m.ask}</Bubble></div>
              <div className={styles.entry}><p>{m.about}</p></div>
            </>
          )}
          {opening && (
            <>
              <div className={styles.entry} data-role="user"><Bubble>{opening.text}</Bubble></div>
              <div className={styles.entry}>
                <p>{opening.typed ? m.cannotRead : ""}{m.intro(steps.length)}</p>
              </div>
              {steps.slice(0, index).map((done, position) => (
                <div key={done} className={styles.turn}>
                  <div className={styles.entry}><p>{m.questions[done]}</p></div>
                  <div className={styles.entry} data-role="user">
                    <Bubble>{answer(done)}</Bubble>
                    {!pending && (
                      <button type="button" className={styles.change} aria-label={m.changeAnswer(answer(done))}
                        onClick={() => setIndex(position)}>{m.change}</button>
                    )}
                  </div>
                </div>
              ))}
              {step && (
                <div key={step} ref={question} className={styles.entry} role="group" aria-label={m.questions[step]} tabIndex={-1}>
                  <p>{m.questions[step]}</p>
                  {step === "weekly" && <p className="muted">{messages.preferences.suggestionsNote}</p>}
                  {choices(step)}
                </div>
              )}
              {pending && <p className={styles.thinking}>{m.building}</p>}
              {error && <p className="error" role="alert">{error}</p>}
            </>
          )}
          <div ref={end} />
        </div>
      </main>
      <div className={styles.dock}>
        {!opening && (
          <div className={styles.starters}>
            {choice("start", m.start, () => start(m.start, false))}
            {!aboutShown && choice("ask", m.ask, () => setAboutShown(true))}
          </div>
        )}
        {!opening && (
          <Composer pending={false} onSend={async (text) => { start(text, true); return true; }} />
        )}
      </div>
      <TabBar current="chat" />
    </>
  );
}
