"use client";

import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useEffect, useId, useOptimistic, useRef, useState, useTransition } from "react";
import { changePreferences } from "@/app/chat/actions";
import { MealImage } from "@/components/cards/meal-row";
import { Icon } from "@/components/icon";
import { addDays, weekdayOf } from "@/lib/dates";
import { useMessages } from "@/lib/i18n/client";
import { METHODS } from "@/lib/options";
import type { DateString, MealSlot, Method } from "@/lib/types";
import { changeWeek, fillRest, moveTo, place, remove, takeBack } from "./actions";
import styles from "./orders.module.css";

/** Sides and staples are extra. They join a meal, everything else replaces it */
export type Dish = {
  menuId: string; name: string; image: string | null; price: number; extra: boolean;
  /** Why it cannot be ordered with the allergens and the receiving condition. include is the way that would make it fit */
  misfit: { short: string; why: string; include: Method | null } | null;
};
/** closed means it cannot be ordered now */
export type LikedDish = Dish & { closed: boolean };
export type Day = { slot: MealSlot; dishes: Dish[] };

const same = (a: MealSlot, b: MealSlot) => a.date === b.date && a.mealTime === b.mealTime;
/** Sorts by day, and lunch before dinner */
const keyOf = ({ date, mealTime }: MealSlot) => `${date} ${mealTime === "lunch" ? 0 : 1}`;
const dishesOn = (days: Day[], slot: MealSlot) => days.find((day) => same(day.slot, slot))?.dishes ?? [];
const withDay = (days: Day[], slot: MealSlot, dishes: Dish[]): Day[] =>
  [...days.filter((day) => !same(day.slot, slot)), { slot, dishes }].sort((a, b) => (keyOf(a.slot) < keyOf(b.slot) ? -1 : 1));

/** The week to read on top, and below it the editor that fills one day after the other with liked dishes */
export function WeekEditor({ days, all, liked, weekStart, weeks, canUndo, notice, top, children }: {
  days: Day[];
  /** Every day and mealtime of the week, to move a meal to */
  all: MealSlot[];
  liked: LikedDish[]; weekStart: DateString; weeks: DateString[]; canUndo: boolean; notice: string | null;
  /** Shown before the week, and children after it */
  top: React.ReactNode; children: React.ReactNode;
}) {
  const messages = useMessages();
  const m = messages.orders;
  const main = useRef<HTMLElement>(null);
  const dayRow = useRef<HTMLDivElement>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [open, setOpen] = useState(true);
  const [moving, setMoving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // What the server will do, shown at once
  const [shown, show] = useOptimistic(days, (now, change: (days: Day[]) => Day[]) => change(now));

  const empty = shown.filter((day) => day.dishes.length === 0);
  const day = shown.find(({ slot }) => keyOf(slot) === chosen) ?? empty[0] ?? shown[0]!;
  const { slot: current, dishes } = day;
  const currentKey = keyOf(current);
  const inWeek = shown.flatMap((other) => other.dishes.map((dish) => dish.menuId));
  const canFill = empty.length > 0 && liked.some((dish) => !dish.extra && !dish.closed && !dish.misfit && !inWeek.includes(dish.menuId));
  const names = (of: Dish[]) => messages.list(of.map((dish) => dish.name));

  // Keeps the current day and the ones beside it in sight
  useEffect(() => {
    const keep = () => {
      const row = main.current?.querySelector("[aria-current=date]")?.parentElement;
      if (!row) return;
      const view = main.current!.getBoundingClientRect();
      const below = (row.nextElementSibling ?? row).getBoundingClientRect().bottom - view.bottom;
      if (below > 0) main.current!.scrollTop += below;
      const above = (row.previousElementSibling ?? row).getBoundingClientRect().top - view.top;
      if (above < 0) main.current!.scrollTop += above;
    };
    keep();
    // The room for the week changes with the editor and the window
    const observer = new ResizeObserver(keep);
    observer.observe(main.current!);
    return () => observer.disconnect();
  }, [currentKey]);
  useEffect(() => {
    dayRow.current?.querySelector("[aria-pressed=true]")?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [currentKey, moving, open]);

  function run(work: () => Promise<string | null>, change?: (days: Day[]) => Day[]) {
    setMessage(null);
    setMoving(false);
    startTransition(async () => {
      if (change) show(change);
      let result: string | null;
      try {
        result = await work();
      } catch (thrown) {
        unstable_rethrow(thrown);
        result = messages.chat.networkError;
      }
      startTransition(() => setMessage(result));
    });
  }

  function put(dish: LikedDish) {
    const others = empty.filter((other) => other !== day);
    const next = others.find(({ slot }) => keyOf(slot) > currentKey) ?? others[0];
    // A side joins a meal, so the day may still need its main
    setChosen(keyOf(dish.extra || !next ? current : next.slot));
    run(() => place(dish.menuId, current), (now) => withDay(now, current, dish.extra
      ? [...dishesOn(now, current).filter((d) => d.menuId !== dish.menuId), dish]
      : [dish, ...dishesOn(now, current).filter((d) => d.extra)]));
  }

  function chooseDay(slot: MealSlot) {
    setChosen(keyOf(slot));
    if (!moving) return;
    setMoving(false);
    if (!same(slot, current)) {
      run(() => moveTo(current, slot), (now) => withDay(withDay(now, slot, dishesOn(now, current)), current, dishesOn(now, slot)));
    }
  }

  /** The button that was pressed goes away, so the focus goes to the day */
  const focusDay = () => dayRow.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus();
  function take(dish?: Dish) {
    setChosen(currentKey);
    focusDay();
    run(() => remove(current, dish?.menuId ?? null),
      (now) => withDay(now, current, dish ? dishesOn(now, current).filter((d) => d.menuId !== dish.menuId) : []));
  }

  const week = weeks.indexOf(weekStart);
  const turn = (by: number, icon: "back" | "next", label: string) => {
    const to = inWeek.length > 0 && weeks[week + by];
    return to
      ? <button type="button" aria-label={label} disabled={pending} onClick={() => run(() => changeWeek(to))}><Icon name={icon} /></button>
      : <span />;
  };
  const title = m.dayWith(current.date, current.mealTime, "");

  return (
    <>
      <main ref={main} className={`${styles.page} ${styles.week}`}>
        {top}
        {/* The order follows its week. Without one, the week is chosen by what is liked */}
        <div className={styles.month}>
          {turn(-1, "back", m.previousWeek)}<h2>{m.span(weekStart, addDays(weekStart, 6))}</h2>{turn(1, "next", m.nextWeek)}
        </div>
        {notice && <p className={styles.closed}>{notice}</p>}
        <ul className={`card ${styles.days}`} aria-busy={pending}>
          {shown.map(({ slot, dishes: there }) => (
            <li key={keyOf(slot)}>
              <button type="button" aria-current={same(slot, current) ? "date" : undefined}
                onClick={() => { setChosen(keyOf(slot)); setMoving(false); setOpen(true); }}>
                <span className={styles.day}><b>{messages.weekdays[weekdayOf(slot.date)]}</b>{messages.dayAndMeal(slot.date, slot.mealTime)}</span>
                {there.length > 0 ? (
                  <>
                    <span data-misfit={there.some((dish) => dish.misfit) || undefined}><MealImage src={there[0]!.image} width={72} /></span>
                    <span className={styles.text}>{there.map((dish) => (
                      <span key={dish.menuId}>{dish.name}{dish.misfit && <small>{dish.misfit.short}</small>}</span>
                    ))}</span>
                    <span>{messages.yen(there.reduce((sum, dish) => sum + dish.price, 0))}</span>
                  </>
                ) : <span className={styles.plus} role="img" aria-label={messages.cards.empty}><Icon name="add" /></span>}
              </button>
            </li>
          ))}
        </ul>
        {children}
      </main>
      <section className={styles.editor} aria-label={m.editor}>
        <div className={styles.head}>
          <h2>{title}</h2>
          {open && canFill && (
            <button type="button" className="chip" aria-label={m.placeAll} disabled={pending} onClick={() => { focusDay(); run(fillRest); }}>{m.auto}</button>
          )}
          {open && dishes.length > 0 && (
            <>
              <button type="button" className="chip" aria-label={m.move} aria-pressed={moving} onClick={() => setMoving(!moving)}><Icon name="move" /></button>
              <button type="button" className="chip" aria-label={m.takeOut(names(dishes))} onClick={() => take()}><Icon name="remove" /></button>
            </>
          )}
          {open && <button type="button" className="chip" aria-label={m.undo} disabled={!canUndo} onClick={() => run(takeBack)}><Icon name="undo" /></button>}
          <button type="button" className={styles.fold} aria-expanded={open} aria-label={open ? m.fold : m.unfold}
            onClick={() => { setOpen(!open); setMoving(false); }}><Icon name="down" /></button>
        </div>
        <p className={styles.say} role="status">{moving ? m.moveWhere : message}</p>
        {open && (
          <>
            <div ref={dayRow} className={styles.dayRow} role="group" aria-label={moving ? m.moveWhere : m.dayToEdit}>
              {(moving ? all : shown.map(({ slot }) => slot)).map((slot) => (
                <button key={keyOf(slot)} type="button" aria-pressed={same(slot, current)} data-to={moving || undefined}
                  aria-label={m.dayWith(slot.date, slot.mealTime, names(dishesOn(shown, slot)))} onClick={() => chooseDay(slot)}>
                  <b>{messages.weekdays[weekdayOf(slot.date)]}</b>{messages.dayAndMeal(slot.date, slot.mealTime)}
                </button>
              ))}
            </div>
            {dishes.length > 1 && (
              <div className={styles.extras}>
                {dishes.map((dish) => (
                  <button key={dish.menuId} type="button" className="chip" aria-label={m.takeOut(dish.name)} onClick={() => take(dish)}>
                    <span>{dish.name}</span><Icon name="close" size={16} />
                  </button>
                ))}
              </div>
            )}
            {liked.length > 0 ? (
              <ul className={styles.tiles} aria-label={m.likes}>
                {liked.map((dish) => {
                  const times = inWeek.filter((id) => id === dish.menuId).length;
                  if (dish.misfit) {
                    return (
                      <li key={dish.menuId}>
                        <Misfit dish={dish} times={times} onInclude={() => run(() => changePreferences({ receive: [...METHODS] }))} />
                      </li>
                    );
                  }
                  return (
                    <li key={dish.menuId}>
                      <button type="button" disabled={dish.closed} aria-pressed={dishes.some((d) => d.menuId === dish.menuId)}
                        aria-label={m.dish(dish.name, dish.price, times)} onClick={() => put(dish)}>
                        <MealImage src={dish.image} width={112} />
                        <span className={styles.name}>{dish.name}</span>
                        <small>{dish.closed ? m.cannotOrder : messages.yen(dish.price)}</small>
                        {times > 0 && <b>×{times}</b>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : <p className={styles.none}>{m.noLikes}<Link className="chip" href="/search">{m.toSearch}</Link></p>}
          </>
        )}
      </section>
    </>
  );
}

/** A liked dish that does not fit. It cannot be placed, and tapping it tells why */
function Misfit({ dish, times, onInclude }: { dish: LikedDish; times: number; onInclude: () => void }) {
  const messages = useMessages();
  const m = messages.orders;
  const id = useId();
  const { short, why, include } = dish.misfit!;
  return (
    <>
      <button type="button" popoverTarget={id} aria-haspopup="dialog" aria-label={`${m.dish(dish.name, dish.price, times)} ${short}`}>
        <span data-misfit><MealImage src={dish.image} width={112} /></span>
        <span className={styles.name}>{dish.name}</span>
        <small><strong>{short}</strong> {messages.yen(dish.price)}</small>
        {times > 0 && <b>×{times}</b>}
      </button>
      {/* With the focus inside, closing gives it back to the dish */}
      <div id={id} popover="auto" role="dialog" aria-label={dish.name} aria-describedby={`${id}why`} tabIndex={-1} className={styles.popup}
        onToggle={(e) => { if (e.newState === "open") e.currentTarget.focus(); }}>
        <p id={`${id}why`}>{why}</p>
        {include && (
          <button type="button" className="chip" popoverTarget={id} popoverTargetAction="hide" onClick={onInclude}>{m.include[include]}</button>
        )}
      </div>
    </>
  );
}
