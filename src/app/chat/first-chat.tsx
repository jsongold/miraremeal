"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { TabBar } from "@/components/tab-bar";
import { useMessages } from "@/lib/i18n/client";
import type { Preferences } from "@/lib/types";
import { startWithPreferences } from "./actions";
import styles from "./chat.module.css";
import { Composer } from "./composer";
import { ChatHeader } from "./header";
import type { PreferenceChoices } from "./load-choices";
import { Answers, answerTo, Bubble, type Step } from "./question";

/** The first visit. Asks only what a meal plan needs, one question at a time */
export function FirstChat({ initial, choices }: { initial: Preferences; choices: PreferenceChoices }) {
  const messages = useMessages();
  const m = messages.first;
  const steps: Step[] = ["days", "budget", ...(choices.areas.length > 1 ? ["area" as const] : []), "effort", "allergens", "weekly"];
  const [prefs, setPrefs] = useState(initial);
  const [aboutShown, setAboutShown] = useState(false);
  /** What the user said to start. null until the conversation starts */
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
        message = await startWithPreferences(updated);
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

  const answer = (of: Step) => answerTo(of, prefs, choices, messages);
  const choice = (key: string, label: string, onClick: () => void) => (
    <button key={key} type="button" className="chip" onClick={onClick}>{label}</button>
  );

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
                  <div className={styles.entry}><p>{messages.preferences.questions[done]}</p></div>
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
                <div key={step} ref={question} className={styles.entry} role="group" aria-label={messages.preferences.questions[step]} tabIndex={-1}>
                  <p>{messages.preferences.questions[step]}</p>
                  {step === "weekly" && <p className="muted">{messages.preferences.suggestionsNote}</p>}
                  <Answers step={step} prefs={prefs} choices={choices} submitLabel={m.next}
                    onChange={(change) => setPrefs({ ...prefs, ...change })} onAnswer={next} />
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
