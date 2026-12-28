"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import { useMessages } from "@/lib/i18n/client";
import { weekdayOf } from "@/lib/dates";
import type { MealSlot } from "@/lib/types";
import styles from "./cards.module.css";

/** Moves a meal without dragging: choose the day, or one earlier or later. dish is what is there now */
export function DayPicker({ slots, current, move }: {
  slots: (MealSlot & { dish: string | null })[]; current: number; move: (from: MealSlot, to: MealSlot) => Promise<string | null>;
}) {
  const messages = useMessages();
  const m = messages.cards;
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function go(to: number) {
    const [from, target] = [slots[current], slots[to]];
    if (pending || to === current || !from || !target) return;
    setError(null);
    startTransition(async () => {
      let message: string | null;
      try {
        message = await move({ date: from.date, mealTime: from.mealTime }, { date: target.date, mealTime: target.mealTime });
      } catch (thrown) {
        unstable_rethrow(thrown);
        message = messages.chat.networkError;
      }
      startTransition(() => setError(message));
    });
  }

  return (
    <section className={styles.picker} aria-busy={pending}>
      <h2>{m.eatOn}</h2>
      <div className={styles.pickerDays} role="group" aria-label={m.eatOn}>
        {slots.map(({ date, mealTime, dish }, i) => (
          <button key={`${date} ${mealTime}`} type="button" aria-pressed={i === current} aria-disabled={pending}
            aria-label={m.moveTo(date, mealTime, i === current ? null : dish)} onClick={() => go(i)}>
            <b>{messages.weekdays[weekdayOf(date)]}</b>{messages.dayAndMeal(date, mealTime)}
          </button>
        ))}
      </div>
      <div className={styles.pickerSteps}>
        <button type="button" className="chip" aria-disabled={pending || current === 0} onClick={() => go(current - 1)}>{m.earlier}</button>
        <button type="button" className="chip" aria-disabled={pending || current === slots.length - 1} onClick={() => go(current + 1)}>{m.later}</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
