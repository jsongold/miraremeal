"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { changePreferences } from "@/app/chat/actions";
import { useCloseSheet } from "@/components/sheet";
import { useMessages } from "@/lib/i18n/client";
import type { Allergen } from "@/lib/types";
import styles from "../me.module.css";

/** What to leave out. Every tap is saved at once, and Done waits for it, so that a failure is seen */
export function AllergenPicker({ allergens, excluded, answered, next, inSheet = false }: {
  allergens: Allergen[]; excluded: string[]; answered: boolean; next: string | null; inSheet?: boolean;
}) {
  const messages = useMessages();
  const m = messages.me;
  const router = useRouter();
  const close = useCloseSheet();
  const [shown, show] = useOptimistic({ excluded, answered });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function finish() {
    if (next) router.replace(next);
    else if (inSheet) close();
    else router.push("/me");
  }

  function choose(list: string[], none = false) {
    startTransition(async () => {
      show({ excluded: list, answered: none || list.length > 0 });
      setError(null);
      let message: string | null;
      try {
        message = await changePreferences({ excludedAllergens: list }, none);
      } catch (thrown) {
        unstable_rethrow(thrown);
        message = messages.chat.networkError;
      }
      startTransition(() => {
        setError(message);
        if (none && !message) finish();
      });
    });
  }

  const chips = (required: boolean) => allergens.filter((a) => a.required === required).map(({ id, name }) => {
    const on = shown.excluded.includes(id);
    return (
      <button key={id} type="button" className="chip" aria-pressed={on}
        onClick={() => choose(on ? shown.excluded.filter((other) => other !== id) : [...shown.excluded, id])}>{name}</button>
    );
  });

  return (
    <div className={styles.picker}>
      <div className={styles.pickerTitle}>
        <h1>{m.leaveOut}</h1>
        {!next && <button type="button" className={styles.done} disabled={pending} onClick={finish}>{m.done}</button>}
      </div>
      {next && !shown.answered && <p>{m.answerFirst}</p>}
      <div className={styles.chips}>
        <button type="button" className="chip" aria-pressed={shown.answered && shown.excluded.length === 0}
          onClick={() => choose([], true)}>{m.none}</button>
        {chips(true)}
      </div>
      <details className={styles.more} open={allergens.some(({ id, required }) => !required && excluded.includes(id))}>
        <summary>{messages.preferences.moreAllergens(allergens.filter(({ required }) => !required).length)}</summary>
        <div className={styles.chips}>{chips(false)}</div>
      </details>
      {error && <p className="error" role="alert">{error}</p>}
      {next && (
        <button type="button" className="button" disabled={pending || !shown.answered} onClick={finish}>
          {messages.cards.confirm}
        </button>
      )}
    </div>
  );
}
