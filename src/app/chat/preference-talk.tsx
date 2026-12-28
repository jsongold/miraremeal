"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { useMessages } from "@/lib/i18n/client";
import type { Preferences } from "@/lib/types";
import { changePreferences } from "./actions";
import styles from "./chat.module.css";
import type { PreferenceChoices } from "./load-choices";
import { Answers, answerTo, Bubble, type Step, STEPS } from "./question";

/** Changes preferences one at a time in the conversation. Saves each answer right away */
export function PreferenceTalk({ prefs, choices, first, onClose }: {
  prefs: Preferences;
  choices: PreferenceChoices;
  /** The question to open first */
  first: Step | null;
  onClose: () => void;
}) {
  const messages = useMessages();
  const m = messages.preferences;
  const [step, setStep] = useState(first);
  const [draft, setDraft] = useState(prefs);
  const [done, setDone] = useState<{ step: Step; answer: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const question = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const steps = STEPS.filter((s) => s !== "area" || choices.areas.length > 1);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
    question.current?.focus({ preventScroll: true });
  }, [step, done, error]);

  function ask(next: Step | null) {
    setDraft(prefs);
    setError(null);
    setStep(next);
  }

  function submit(asked: Step, change: Partial<Preferences>) {
    const updated = { ...draft, ...change };
    setDraft(updated);
    setError(null);
    startTransition(async () => {
      let message: string | null;
      try {
        message = await changePreferences(change);
      } catch (thrown) {
        unstable_rethrow(thrown);
        message = messages.chat.networkError;
      }
      startTransition(() => {
        setError(message);
        if (message) return;
        setDone((before) => [...before, { step: asked, answer: answerTo(asked, updated, choices, messages) }]);
        setStep(null);
      });
    });
  }

  return (
    <>
      {done.map((turn, i) => (
        <div key={i} className={styles.turn}>
          <div className={styles.entry}><p>{m.questions[turn.step]}</p></div>
          <div className={styles.entry} data-role="user"><Bubble>{turn.answer}</Bubble></div>
          <div className={styles.entry}><p>{m.changed}</p></div>
        </div>
      ))}
      <div key={step ?? "menu"} ref={question} className={styles.entry} role="group" tabIndex={-1}
        aria-label={step ? m.questions[step] : m.which}>
        <p>{step ? m.questions[step] : m.which}</p>
        {step === "weekly" && <p className="muted">{m.suggestionsNote}</p>}
        <fieldset className={styles.answers} disabled={pending}>
          {step ? (
            <Answers step={step} prefs={draft} choices={choices} submitLabel={m.submit}
              onChange={(change) => setDraft({ ...draft, ...change })} onAnswer={(change) => submit(step, change)} />
          ) : (
            <div className={styles.current}>
              {steps.map((s) => (
                <button key={s} type="button" onClick={() => ask(s)}>
                  <span>{m.names[s]}</span><b>{answerTo(s, prefs, choices, messages)}</b>
                </button>
              ))}
            </div>
          )}
          <button type="button" className={styles.change} onClick={() => (step ? ask(null) : onClose())}>
            {step ? m.back : m.finish}
          </button>
        </fieldset>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <div ref={end} />
    </>
  );
}
