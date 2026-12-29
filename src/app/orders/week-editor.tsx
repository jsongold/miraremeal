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

/** Sides and staples are extra. They come after the mains */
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

/** The dishes of a day, each once with how many there are */
const counted = (dishes: Dish[]) =>
  [...Map.groupBy(dishes, (dish) => dish.menuId).values()].map((all) => ({ dish: all[0]!, times: all.length }));

/** The week to read on top, and below it the editor that fills a day with liked dishes */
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
  const nameOf = (name: string, times: number) => (times > 1 ? `${name} ×${times}` : name);
  const names = (of: Dish[]) => messages.list(counted(of).map(({ dish, times }) => nameOf(dish.name, times)));
  // A dish of the day can be changed here even if it is no longer liked
  const tiles: LikedDish[] = [
    ...counted(dishes).flatMap(({ dish }) => (liked.some((d) => d.menuId === dish.menuId) ? [] : { ...dish, closed: false })), ...liked,
  ];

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

  function put(dish: Dish) {
    setChosen(currentKey);
    run(() => place(dish.menuId, current), (now) => withDay(now, current,
      [...dishesOn(now, current), dish].sort((a, b) => Number(a.extra) - Number(b.extra))));
  }

  function chooseDay(slot: MealSlot) {
    setChosen(keyOf(slot));
    if (!moving) return;
    setMoving(false);
    if (!same(slot, current)) {
      run(() => moveTo(current, slot), (now) => withDay(withDay(now, slot, dishesOn(now, current)), current, dishesOn(now, slot)));
    }
  }

  const focusDay = () => dayRow.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus();
  /** Empties the day, or takes one of a dish from it */
  function take(dish?: Dish) {
    setChosen(currentKey);
    // The button that was pressed goes away with the last one
    if (!dish || dishes.filter((d) => d.menuId === dish.menuId).length === 1) focusDay();
    run(() => remove(current, dish?.menuId ?? null), (now) => {
      const there = dishesOn(now, current);
      const last = there.findLastIndex((d) => d.menuId === dish?.menuId);
      return withDay(now, current, dish ? there.filter((_, i) => i !== last) : []);
    });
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
                  <span className={styles.meal} data-many={new Set(there.map((dish) => dish.menuId)).size > 1 || undefined}>
                    <span className={styles.plates}>{counted(there).map(({ dish }) => (
                      <span key={dish.menuId} data-misfit={dish.misfit !== null || undefined}><MealImage src={dish.image} width={72} /></span>
                    ))}</span>
                    <span className={styles.names}>
                      {counted(there).map(({ dish, times }) => (
                        <span key={dish.menuId}>{nameOf(dish.name, times)}{dish.misfit && <small> {dish.misfit.short}</small>}</span>
                      ))}
                      <span>{messages.yen(there.reduce((sum, dish) => sum + dish.price, 0))}</span>
                    </span>
                  </span>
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
            {tiles.length > 0 ? (
              <ul className={styles.tiles} aria-label={m.likes}>
                {tiles.map((dish) => (
                  <Tile key={dish.menuId} dish={dish} times={dishes.filter((d) => d.menuId === dish.menuId).length}
                    onAdd={() => put(dish)} onTake={() => take(dish)}
                    onInclude={() => run(() => changePreferences({ receive: [...METHODS] }))} />
                ))}
              </ul>
            ) : <p className={styles.none}>{m.noLikes}<Link className="chip" href="/search">{m.toSearch}</Link></p>}
          </>
        )}
      </section>
    </>
  );
}

/** A dish to add to the day. times is how often the day has it. One that does not fit cannot be added, and tapping it tells why */
function Tile({ dish, times, onAdd, onTake, onInclude }: {
  dish: LikedDish; times: number; onAdd: () => void; onTake: () => void; onInclude: () => void;
}) {
  const messages = useMessages();
  const m = messages.orders;
  const id = useId();
  const { name, price, misfit, closed } = dish;
  return (
    <li data-chosen={times > 0 || undefined}>
      <button type="button" disabled={closed} aria-label={`${m.dish(name, price, times)}${misfit ? ` ${misfit.short}` : ""}`}
        {...(misfit ? { popoverTarget: id, "aria-haspopup": "dialog" as const } : { onClick: onAdd })}>
        <span className={styles.plate} data-misfit={misfit !== null || undefined}><MealImage src={dish.image} width={112} /></span>
        <span className={styles.name}>{name}</span>
        <small>{misfit && <strong>{misfit.short}</strong>}{closed ? m.cannotOrder : messages.yen(price)}</small>
        {times > 0 && <b>×{times}</b>}
      </button>
      {times > 0 && <button type="button" className={styles.less} aria-label={m.takeOne(name)} onClick={onTake}><Icon name="less" /></button>}
      {/* With the focus inside, closing gives it back to the dish */}
      {misfit && (
        <div id={id} popover="auto" role="dialog" aria-label={name} aria-describedby={`${id}why`} tabIndex={-1} className={styles.popup}
          onToggle={(e) => { if (e.newState === "open") e.currentTarget.focus(); }}>
          <p id={`${id}why`}>{misfit.why}</p>
          {misfit.include && (
            <button type="button" className="chip" popoverTarget={id} popoverTargetAction="hide" onClick={onInclude}>{m.include[misfit.include]}</button>
          )}
        </div>
      )}
    </li>
  );
}
