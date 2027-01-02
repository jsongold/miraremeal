"use client";

import Link from "next/link";
import { useEffect, useId, useOptimistic, useRef, useState, useTransition } from "react";
import type { Key } from "@/api/call";
import { useAsk } from "@/api/use-ask";
import { MealImage } from "@/components/cards/meal-row";
import { Icon } from "@/components/icon";
import { addDays, weekdayOf } from "@/lib/dates";
import { useMessages } from "@/lib/i18n/client";
import { METHODS } from "@/lib/options";
import type { DateString, Method } from "@/lib/types";
import styles from "./orders.module.css";

/** Sides and staples are extra. They come after the mains */
export type Dish = {
  menuId: string; name: string; image: string | null; price: number; extra: boolean;
  /** Why it cannot be ordered with the allergens and the receiving condition. include is the way that would make it fit */
  misfit: { short: string; why: string; include: Method | null } | null;
};
/** closed means it cannot be ordered now */
export type LikedDish = Dish & { closed: boolean };
export type Day = { date: DateString; dishes: Dish[] };

const dishesOn = (days: Day[], date: DateString) => days.find((day) => day.date === date)?.dishes ?? [];
const withDay = (days: Day[], date: DateString, dishes: Dish[]): Day[] =>
  [...days.filter((day) => day.date !== date), { date, dishes }].sort((a, b) => (a.date < b.date ? -1 : 1));

/** The dishes of a day, each once with how many there are */
const counted = (dishes: Dish[]) =>
  [...Map.groupBy(dishes, (dish) => dish.menuId).values()].map((all) => ({ dish: all[0]!, times: all.length }));

const nameOf = (name: string, times: number) => (times > 1 ? `${name} ×${times}` : name);

/** The week to read on top, and below it the editor that fills a day with liked dishes */
export function WeekEditor({ days, all, liked, weekStart, weeks, canUndo, notice, children }: {
  days: Day[];
  /** Every day of the week, to move a day to */
  all: DateString[];
  liked: LikedDish[]; weekStart: DateString; weeks: DateString[]; canUndo: boolean; notice: string | null;
  /** Shown after the week */
  children: React.ReactNode;
}) {
  const messages = useMessages();
  const m = messages.orders;
  const ask = useAsk();
  const main = useRef<HTMLElement>(null);
  const dayRow = useRef<HTMLDivElement>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [open, setOpen] = useState(true);
  /** The chosen day in the week is as low as the others. Adding a dish does that, and so does tapping the day again */
  const [shut, setShut] = useState(false);
  const [moving, setMoving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // What the server will do, shown at once
  const [shown, show] = useOptimistic(days, (now, change: (days: Day[]) => Day[]) => change(now));

  const empty = shown.filter((day) => day.dishes.length === 0);
  const day = shown.find(({ date }) => date === chosen) ?? empty[0] ?? shown[0]!;
  const { date: current, dishes } = day;
  const inWeek = shown.flatMap((other) => other.dishes.map((dish) => dish.menuId));
  const canFill = empty.length > 0 && liked.some((dish) => !dish.extra && !dish.closed && !dish.misfit && !inWeek.includes(dish.menuId));
  // Told until the day has something
  const hint = dishes.length === 0 && liked.some((dish) => !dish.closed && !dish.misfit) ? m.tapToAdd : null;
  const names = (of: Dish[]) => messages.list(counted(of).map(({ dish, times }) => nameOf(dish.name, times)));
  // A dish of the day can be changed here even if it is no longer liked
  const tiles: LikedDish[] = [
    ...counted(dishes).flatMap(({ dish }) => (liked.some((d) => d.menuId === dish.menuId) ? [] : { ...dish, closed: false })), ...liked,
  ];

  // Keeps the current day and the ones beside it in sight. Until the person touches a day, the week starts at its top
  const touched = chosen !== null;
  useEffect(() => {
    if (!touched) return;
    const keep = () => {
      const row = main.current?.querySelector("[aria-current=date]")?.parentElement;
      if (!row) return;
      // The current day comes last, so that it wins when they do not all fit
      for (const each of [row.nextElementSibling, row.previousElementSibling, row]) {
        if (!each) continue;
        const view = main.current!.getBoundingClientRect();
        const { top, bottom } = each.getBoundingClientRect();
        // A day taller than the view shows its end, where a dish is added
        if (bottom > view.bottom || bottom - top > view.height) main.current!.scrollTop += bottom - view.bottom;
        else if (top < view.top) main.current!.scrollTop += top - view.top;
      }
    };
    keep();
    // The room for the week changes with the editor and the window
    const observer = new ResizeObserver(keep);
    observer.observe(main.current!);
    return () => observer.disconnect();
  }, [current, dishes.length, shut, touched]);
  useEffect(() => {
    dayRow.current?.querySelector("[aria-pressed=true]")?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [current, moving, open]);

  const edit = (key: Key & `POST /week/${string}`, body: Record<string, unknown> = {}) => () => ask(key, { body }, { ...m.failures, failed: m.changeFailed });
  function run(work: () => Promise<string | null>, change?: (days: Day[]) => Day[]) {
    setMessage(null);
    setMoving(false);
    startTransition(async () => {
      if (change) show(change);
      const result = await work();
      startTransition(() => setMessage(result));
    });
  }

  function put(dish: Dish) {
    setChosen(current);
    setShut(true);
    run(edit("POST /week/place", { menuId: dish.menuId, date: current }), (now) => withDay(now, current,
      [...dishesOn(now, current), dish].sort((a, b) => Number(a.extra) - Number(b.extra))));
  }

  function chooseDay(date: DateString) {
    setChosen(date);
    setShut(false);
    if (!moving) return;
    setMoving(false);
    if (date !== current) {
      run(edit("POST /week/move", { from: current, to: date }), (now) => withDay(withDay(now, date, dishesOn(now, current)), current, dishesOn(now, date)));
    }
  }

  function tapDay(date: DateString) {
    const again = date === current && new Set(dishes.map((dish) => dish.menuId)).size > 1;
    setChosen(date);
    setMoving(false);
    setShut(again && !shut);
    if (!again) setOpen(true);
  }

  const focusDay = () => dayRow.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus();
  /** Empties the day, or takes one of a dish from it */
  function take(dish?: Dish) {
    setChosen(current);
    // The button that was pressed goes away with the last one
    if (!dish || dishes.filter((d) => d.menuId === dish.menuId).length === 1) focusDay();
    run(edit("POST /week/remove", { date: current, menuId: dish?.menuId ?? null }), (now) => {
      const there = dishesOn(now, current);
      const last = there.findLastIndex((d) => d.menuId === dish?.menuId);
      return withDay(now, current, dish ? there.filter((_, i) => i !== last) : []);
    });
  }

  const week = weeks.indexOf(weekStart);
  const turn = (by: number, icon: "back" | "next", label: string) => {
    const to = inWeek.length > 0 && weeks[week + by];
    return to
      ? <button type="button" aria-label={label} disabled={pending} onClick={() => run(edit("POST /week/start", { weekStart: to }))}><Icon name={icon} /></button>
      : <span />;
  };
  const title = m.dayWith(current, "");

  return (
    <>
      {/* The order follows its week. Without one, the week is chosen by what is liked. It stays while the days scroll */}
      <div className={`${styles.month} ${styles.fixed}`}>
        {turn(-1, "back", m.previousWeek)}<h2>{m.span(weekStart, addDays(weekStart, 6))}</h2>{turn(1, "next", m.nextWeek)}
      </div>
      <main ref={main} className={`${styles.page} ${styles.week}`}>
        {notice && <p className={styles.closed}>{notice}</p>}
        <ul className={`card ${styles.days}`} aria-busy={pending}>
          {shown.map(({ date, dishes: there }) => (
            <li key={date}>
              <button type="button" aria-current={date === current ? "date" : undefined}
                aria-expanded={new Set(there.map((dish) => dish.menuId)).size > 1 ? date === current && !shut : undefined}
                onClick={() => tapDay(date)}>
                <span className={styles.day}><b>{messages.weekdays[weekdayOf(date)]}</b>{messages.monthDay(date)}</span>
                {there.length > 0 ? (
                  <DayDishes dishes={counted(there)} open={date === current && !shut} />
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
            <button type="button" className="chip" aria-label={m.placeAll} disabled={pending} onClick={() => { focusDay(); run(edit("POST /week/fill")); }}>{m.auto}</button>
          )}
          {open && dishes.length > 0 && (
            <>
              <button type="button" className="chip" aria-label={m.move} aria-pressed={moving} onClick={() => setMoving(!moving)}><Icon name="move" /></button>
              <button type="button" className="chip" aria-label={m.takeOut(names(dishes))} onClick={() => take()}><Icon name="remove" /></button>
            </>
          )}
          {open && <button type="button" className="chip" aria-label={m.undo} disabled={!canUndo} onClick={() => run(edit("POST /week/undo"))}><Icon name="undo" /></button>}
          <button type="button" className={styles.fold} aria-expanded={open} aria-label={open ? m.fold : m.unfold}
            onClick={() => { setOpen(!open); setMoving(false); }}><Icon name="down" /></button>
        </div>
        <p className={styles.say} role="status">{moving ? m.moveWhere : message ?? (open ? hint : null)}</p>
        {open && (
          <>
            <div ref={dayRow} className={styles.dayRow} role="group" aria-label={moving ? m.moveWhere : m.dayToEdit}>
              {(moving ? all : shown.map(({ date }) => date)).map((date) => (
                <button key={date} type="button" aria-pressed={date === current} data-to={moving || undefined}
                  aria-label={m.dayWith(date, names(dishesOn(shown, date)))} onClick={() => chooseDay(date)}>
                  <b>{messages.weekdays[weekdayOf(date)]}</b>{messages.monthDay(date)}
                </button>
              ))}
            </div>
            {tiles.length > 0 ? (
              <ul className={styles.tiles} aria-label={m.likes}>
                {tiles.map((dish) => (
                  <Tile key={dish.menuId} dish={dish} times={dishes.filter((d) => d.menuId === dish.menuId).length}
                    onAdd={() => put(dish)} onTake={() => take(dish)}
                    onInclude={() => run(() => ask("POST /preferences", { body: { change: { receive: [...METHODS] } } }, messages.preferences))} />
                ))}
              </ul>
            ) : <p className={styles.none}>{m.noLikes}<Link className="chip" href="/search">{m.toSearch}</Link></p>}
          </>
        )}
      </section>
    </>
  );
}

const PICTURES = 3;

/** The dishes of a day in the week. An open day has a line for each, and the others keep one height however many there are */
function DayDishes({ dishes, open }: { dishes: ReturnType<typeof counted>; open: boolean }) {
  const messages = useMessages();
  const m = messages.orders;
  const price = <span className={styles.price}>{messages.yen(dishes.reduce((sum, { dish, times }) => sum + dish.price * times, 0))}</span>;
  const [first] = dishes;
  const count = (of: typeof dishes) => of.reduce((sum, { times }) => sum + times, 0);
  if (open || dishes.length === 1) {
    return (
      <span className={styles.meal}>
        <span className={styles.dishes}>
          {dishes.map(({ dish, times }) => (
            <span key={dish.menuId} data-misfit={dish.misfit !== null || undefined}>
              <MealImage src={dish.image} width={52} />
              <span>{nameOf(dish.name, times)}{dish.misfit && <small> {dish.misfit.short}</small>}</span>
            </span>
          ))}
        </span>
        {price}
      </span>
    );
  }
  const misfit = dishes.find(({ dish }) => dish.misfit)?.dish.misfit;
  return (
    <span className={styles.summary}>
      <span className={styles.plates}>
        {dishes.slice(0, PICTURES).map(({ dish, times }) => (
          <span key={dish.menuId} data-misfit={dish.misfit !== null || undefined}>
            <MealImage src={dish.image} width={48} />{times > 1 && <b>×{times}</b>}
          </span>
        ))}
        {dishes.length > PICTURES && <span className={styles.rest}>+{count(dishes.slice(PICTURES))}</span>}
        {price}
      </span>
      <span className={styles.line}>
        <span>{first!.dish.name}</span><span>{m.andMore(count(dishes.slice(1)))}</span>{misfit && <small>{misfit.short}</small>}
      </span>
    </span>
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
