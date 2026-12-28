"use client";

import { useMessages } from "@/lib/i18n/client";
import { weekdayOf } from "@/lib/dates";
import type { MealSlot } from "@/lib/types";
import styles from "./cards.module.css";

/** Moves a meal without dragging: choose the day, or one earlier or later. dish is what is there now */
export function DayPicker({ slots, current, onPick }: {
  slots: (MealSlot & { dish: string | null })[]; current: number; onPick: (to: number) => void;
}) {
  const messages = useMessages();
  const m = messages.cards;
  const pick = (to: number) => { if (to !== current && slots[to]) onPick(to); };
  return (
    <section className={styles.picker}>
      <h2>{slots[current]?.dish}</h2>
      <div className={styles.pickerDays} role="group" aria-label={m.eatOn}>
        {slots.map(({ date, mealTime, dish }, i) => (
          <button key={`${date} ${mealTime}`} type="button" aria-pressed={i === current}
            aria-label={m.moveTo(date, mealTime, i === current ? null : dish)} onClick={() => pick(i)}>
            <b>{messages.weekdays[weekdayOf(date)]}</b>{messages.dayAndMeal(date, mealTime)}
          </button>
        ))}
      </div>
      <div className={styles.pickerSteps}>
        <button type="button" className="chip" aria-disabled={current === 0} onClick={() => pick(current - 1)}>{m.earlier}</button>
        <button type="button" className="chip" aria-disabled={current === slots.length - 1} onClick={() => pick(current + 1)}>{m.later}</button>
      </div>
    </section>
  );
}
