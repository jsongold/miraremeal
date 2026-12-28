"use client";

import Image from "next/image";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { MealImage } from "@/components/cards/meal-row";
import { Icon } from "@/components/icon";
import { CloseSheetButton, Sheet } from "@/components/sheet";
import { addDays, weekdayOf } from "@/lib/dates";
import { useMessages } from "@/lib/i18n/client";
import type { DateString, MealSlot } from "@/lib/types";
import { changeWeek, moveTo, place, placeRest, takeOff } from "./actions";
import styles from "./orders.module.css";

/** offerId is null if it cannot be ordered now. Sides and staples join a meal, everything else replaces it */
export type BoardDish = { menuId: string; offerId: string | null; name: string; image: string | null; price: number; extra: boolean };
export type BoardDay = { slot: MealSlot; dishes: BoardDish[] };
type Board = { waiting: BoardDish[]; days: BoardDay[] };
/** What is dragged or tapped: a dish without a day, or everything on a day */
type Held = { dish: BoardDish } | { from: MealSlot };

const DRAG_START = 6;
/** Dragging this close to the edge of the scrolling area scrolls it */
const EDGE = 56;
const SCROLL_STEP = 8;

const same = (a: MealSlot, b: MealSlot) => a.date === b.date && a.mealTime === b.mealTime;
const keyOf = ({ date, mealTime }: MealSlot) => `${date} ${mealTime}`;

/** What the server will do, shown at once */
function drop({ waiting, days }: Board, held: Held, to: MealSlot): Board {
  if ("dish" in held) {
    const there = days.find((day) => same(day.slot, to))?.dishes ?? [];
    const { dish } = held;
    const dishes = dish.extra ? [...there.filter((d) => d.menuId !== dish.menuId), dish] : [dish, ...there.filter((d) => d.extra)];
    const taken = waiting.findIndex((d) => d.menuId === dish.menuId);
    return {
      waiting: [...waiting.filter((_, i) => i !== taken), ...there.filter((d) => !dishes.includes(d))],
      days: days.map((day) => (same(day.slot, to) ? { ...day, dishes } : day)),
    };
  }
  const at = (slot: MealSlot) => days.find((day) => same(day.slot, slot))?.dishes ?? [];
  return { waiting, days: days.map((day) =>
    same(day.slot, to) ? { ...day, dishes: at(held.from) } : same(day.slot, held.from) ? { ...day, dishes: at(to) } : day) };
}

/**
 * Dishes without a day on top, then the days. Dragging a picture to a day puts it there, and swaps two days.
 * Tapping a picture offers the days as buttons, also those that are not in the list.
 */
export function DayBoard({ waiting, days, all, weekStart, weeks }: Board & {
  /** Every day and mealtime of the week */
  all: MealSlot[]; weekStart: DateString; weeks: DateString[];
}) {
  const messages = useMessages();
  const m = messages.orders;
  const board = useRef<HTMLDivElement>(null);
  const stop = useRef<AbortController>(null);
  const dragged = useRef(false);
  const [drag, setDrag] = useState<{ held: Held; image: string | null; over: string | null; x: number; y: number } | null>(null);
  const [opened, setOpened] = useState<Held | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [shown, show] = useOptimistic({ waiting, days }, (now: Board, [held, to]: [Held, MealSlot]) => drop(now, held, to));

  useEffect(() => () => stop.current?.abort(), []);

  function run(work: () => Promise<string | null>, first?: () => void) {
    setMessage(null);
    setOpened(null);
    startTransition(async () => {
      first?.();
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

  const put = (held: Held, to: MealSlot) => run(
    () => ("dish" in held ? place(held.dish.menuId, to) : moveTo(held.from, to)), () => show([held, to]));

  function grab(e: React.PointerEvent, held: Held, image: string | null) {
    dragged.current = false;
    if (e.button !== 0 || !e.isPrimary || pending) return;
    const scroller = board.current!.closest("main")!;
    const start = { x: e.clientX, y: e.clientY };
    let at = start;
    let over: MealSlot | null = null;
    let frame = 0;

    const update = () => {
      // Above or below the days, it means the nearest one. Over the dishes without a day, it means none
      const away = (element: Element) => {
        const { top, bottom } = element.getBoundingClientRect();
        return Math.max(top - at.y, at.y - bottom, 0);
      };
      const tray = board.current!.querySelector("[data-tray]");
      const rows = [...board.current!.querySelectorAll<HTMLElement>("[data-day]")];
      const nearest = rows.reduce((a, b) => (away(b) < away(a) ? b : a));
      const target = tray && away(tray) === 0 ? undefined : nearest.dataset.day;
      over = shown.days.find(({ slot }) => keyOf(slot) === target && !("from" in held && same(slot, held.from)))?.slot ?? null;
      setDrag({ held, image, over: over && keyOf(over), ...at });
    };
    const scroll = () => {
      frame = requestAnimationFrame(scroll);
      const { top, bottom } = scroller.getBoundingClientRect();
      // Only in the direction of the drag, so that picking up near the edge does not scroll
      const step = at.y < Math.min(top + EDGE, start.y) ? -SCROLL_STEP : at.y > Math.max(bottom - EDGE, start.y) ? SCROLL_STEP : 0;
      if (step === 0) return;
      scroller.scrollBy({ top: step, behavior: "instant" });
      update();
    };
    const control = new AbortController();
    const { signal } = control;
    stop.current?.abort();
    stop.current = control;
    signal.addEventListener("abort", () => cancelAnimationFrame(frame));
    const end = (to: MealSlot | null) => {
      control.abort();
      setDrag(null);
      if (dragged.current && to) put(held, to);
      // The click that ends a drag comes right after this
      setTimeout(() => { dragged.current = false; });
    };

    addEventListener("pointermove", (moved) => {
      if (moved.pointerId !== e.pointerId) return;
      if (!dragged.current && Math.hypot(moved.clientX - start.x, moved.clientY - start.y) < DRAG_START) return;
      if (!dragged.current) frame = requestAnimationFrame(scroll);
      dragged.current = true;
      at = { x: moved.clientX, y: moved.clientY };
      update();
    }, { signal });
    addEventListener("pointerup", (up) => { if (up.pointerId === e.pointerId) end(over); }, { signal });
    addEventListener("pointercancel", (gone) => { if (gone.pointerId === e.pointerId) end(null); }, { signal });
    addEventListener("keydown", (key) => { if (key.key === "Escape") end(null); }, { signal });
  }

  const week = weeks.indexOf(weekStart);
  const turn = (by: number, icon: "back" | "next", label: string) => {
    const to = weeks[week + by];
    return to
      ? <button type="button" aria-label={label} disabled={pending} onClick={() => run(() => changeWeek(to))}><Icon name={icon} /></button>
      : <span />;
  };
  const placed = shown.days.some((day) => day.dishes.length > 0);
  const dishesOf = (held: Held) => ("dish" in held ? [held.dish] : shown.days.find((day) => same(day.slot, held.from))?.dishes ?? []);
  const names = (dishes: BoardDish[]) => messages.list(dishes.map((d) => d.name));

  return (
    <div ref={board} className={styles.board} aria-busy={pending} data-dragging={drag !== null || undefined}
      // A drag must not open the days
      onClickCapture={(e) => { if (dragged.current) { e.preventDefault(); e.stopPropagation(); } }}
      // A long press on a picture would open a menu
      onContextMenu={(e) => { if ((e.target as Element).closest("[data-grip]")) e.preventDefault(); }}>
      {/* The order follows its week. Without one, the week is chosen by what is picked */}
      <div className={styles.month}>
        {placed ? turn(-1, "back", m.previousWeek) : <span />}
        <h2>{m.span(weekStart, addDays(weekStart, 6))}</h2>
        {placed ? turn(1, "next", m.nextWeek) : <span />}
      </div>
      {shown.waiting.length > 0 && (
        <section data-tray className={styles.waiting} aria-label={m.waiting(shown.waiting.length)}>
          <div className={styles.between}>
            <h3>{m.waiting(shown.waiting.length)}</h3>
            <button type="button" className="chip" disabled={pending} onClick={() => run(placeRest)}>{m.placeAll}</button>
          </div>
          <ul>
            {shown.waiting.map((dish, i) => (
              <li key={`${dish.menuId} ${shown.waiting.slice(0, i).filter((d) => d.menuId === dish.menuId).length}`}>
                <button type="button" className={styles.tile} data-grip={dish.offerId ? true : undefined} data-closed={!dish.offerId || undefined}
                  data-held={drag && "dish" in drag.held && drag.held.dish === dish || undefined}
                  aria-label={m.chooseDay(dish.name)} onClick={() => { if (!pending) setOpened({ dish }); }}
                  onPointerDown={(e) => { if (dish.offerId) grab(e, { dish }, dish.image); }}>
                  <MealImage src={dish.image} width={72} />
                  <span>{dish.name}</span>
                  {!dish.offerId && <small>{m.cannotOrder}</small>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className={message ? styles.closed : styles.quiet} role="status">{message}</p>
      <ul className={`card ${styles.days}`}>
        {shown.days.map(({ slot, dishes }) => (
          <li key={keyOf(slot)} data-day={keyOf(slot)} data-over={drag?.over === keyOf(slot) || undefined}
            data-held={drag && "from" in drag.held && same(drag.held.from, slot) || undefined}>
            <span className={styles.day}><b>{messages.weekdays[weekdayOf(slot.date)]}</b>{messages.dayAndMeal(slot.date, slot.mealTime)}</span>
            {dishes.length > 0 ? (
              <>
                <button type="button" className={styles.grip} data-grip aria-label={messages.cards.changeDay(names(dishes))}
                  onPointerDown={(e) => grab(e, { from: slot }, dishes[0]!.image)}
                  onClick={() => { if (!pending) setOpened({ from: slot }); }}>
                  <MealImage src={dishes[0]!.image} width={72} /><span><Icon name="grip" size={16} /></span>
                </button>
                <span className={styles.text}>
                  {dishes.map((dish) => <Link key={dish.menuId} href={`/items/${dish.offerId}`} scroll={false}>{dish.name}</Link>)}
                </span>
                <span>{messages.yen(dishes.reduce((sum, dish) => sum + dish.price, 0))}</span>
              </>
            ) : <span className={styles.empty}>{messages.cards.empty}</span>}
          </li>
        ))}
      </ul>
      {drag && (
        <span className={styles.ghost} style={{ left: drag.x, top: drag.y }}>
          {drag.image && <Image src={drag.image} alt="" width={72} height={52} />}
        </span>
      )}
      {opened && (
        <Sheet label={messages.cards.eatOn} compact onClose={() => setOpened(null)}>
          <CloseSheetButton />
          <section className={styles.picker}>
            <ul>
              {dishesOf(opened).map((dish) => (
                <li key={dish.menuId}>
                  <b>{dish.name}</b>
                  {"from" in opened && (
                    <button type="button" className="chip" aria-label={m.noDayNamed(dish.name)} onClick={() => run(() => takeOff(dish.menuId, opened.from, false))}>{m.noDay}</button>
                  )}
                  <button type="button" className="chip" aria-label={m.takeOut(dish.name)} onClick={() => run(() => takeOff(dish.menuId, "from" in opened ? opened.from : null, true))}>{m.remove}</button>
                </li>
              ))}
            </ul>
            {"dish" in opened && !opened.dish.offerId ? <p className={styles.closed}>{m.closedItem}</p> : (
              <div className={styles.pickerDays} role="group" aria-label={messages.cards.eatOn}>
                {all.map((slot) => {
                  const there = shown.days.find((day) => same(day.slot, slot))?.dishes ?? [];
                  const current = "from" in opened && same(opened.from, slot);
                  return (
                    <button key={keyOf(slot)} type="button" aria-pressed={current} data-taken={there.length > 0 || undefined}
                      aria-label={m.dayWith(slot.date, slot.mealTime, current ? "" : names(there))}
                      onClick={() => (current ? setOpened(null) : put(opened, slot))}>
                      <b>{messages.weekdays[weekdayOf(slot.date)]}</b>{messages.dayAndMeal(slot.date, slot.mealTime)}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </Sheet>
      )}
    </div>
  );
}
