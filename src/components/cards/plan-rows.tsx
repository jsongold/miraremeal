"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { useMessages } from "@/lib/i18n/client";
import type { MealSlot } from "@/lib/types";
import { Icon } from "../icon";
import { CloseSheetButton, Sheet } from "../sheet";
import { DayPicker } from "./day-picker";
import styles from "./cards.module.css";

/** Moves a meal to another slot. Returns a message to show only when it fails */
export type MoveAction = (proposalId: string, from: MealSlot, to: MealSlot) => Promise<string | null>;

/** meal is null for a slot without a meal */
export type PlanRow = {
  slot: MealSlot; day: React.ReactNode; changed: boolean;
  meal: { name: string; picture: React.ReactNode; text: React.ReactNode } | null;
};

const DRAG_START = 6;
/** Dragging this close to the edge of the scrolling area scrolls it */
const EDGE = 56;
const SCROLL_STEP = 8;

/** The meals of a plan on their days. Dragging a picture to another day swaps the two. Tapping it offers the days as buttons */
export function PlanRows({ proposalId, rows, status, move }: {
  proposalId: string; rows: PlanRow[]; status: string; move: MoveAction;
}) {
  const messages = useMessages();
  const list = useRef<HTMLUListElement>(null);
  const stop = useRef<AbortController>(null);
  const dragged = useRef(false);
  const [drag, setDrag] = useState<{ from: number; over: number | null; dy: number } | null>(null);
  /** The row whose days are offered */
  const [picking, setPicking] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [shown, swap] = useOptimistic(rows, (now, [from, to]: [number, number]) =>
    now.map((row, i) => ({ ...row, meal: now[i === from ? to : i === to ? from : i]!.meal, changed: i === to })));

  useEffect(() => () => stop.current?.abort(), []);

  function drop(from: number, to: number) {
    setError(null);
    startTransition(async () => {
      swap([from, to]);
      let message: string | null;
      try {
        message = await move(proposalId, rows[from]!.slot, rows[to]!.slot);
      } catch (thrown) {
        unstable_rethrow(thrown);
        message = messages.chat.networkError;
      }
      startTransition(() => setError(message));
    });
  }

  function grab(e: React.PointerEvent) {
    dragged.current = false;
    if (e.button !== 0 || !e.isPrimary || pending || !(e.target as Element).closest("[data-grip]")) return;
    const row = (e.target as Element).closest("li")!;
    const from = [...list.current!.children].indexOf(row);
    const scroller = row.closest("main");
    const start = { x: e.clientX, y: e.clientY, scroll: scroller?.scrollTop ?? 0 };
    let at = start.y;
    let over: number | null = null;
    let frame = 0;

    const update = () => {
      const { left, width } = list.current!.getBoundingClientRect();
      // The dragged row lets the pointer through, so this finds the row below it
      // Over the header or the input, it means the nearest visible row
      const area = scroller?.getBoundingClientRect();
      const y = area ? Math.min(Math.max(at, area.top + 1), area.bottom - 1) : at;
      const target = document.elementFromPoint(left + width / 2, y)?.closest("li");
      const index = target ? [...list.current!.children].indexOf(target) : -1;
      over = index < 0 || index === from ? null : index;
      setDrag({ from, over, dy: at - start.y + (scroller?.scrollTop ?? 0) - start.scroll });
    };
    const scroll = () => {
      frame = requestAnimationFrame(scroll);
      if (!scroller) return;
      const { top, bottom } = scroller.getBoundingClientRect();
      // Only in the direction of the drag, so that picking up a row near the edge does not scroll
      const step = at < Math.min(top + EDGE, start.y) ? -SCROLL_STEP : at > Math.max(bottom - EDGE, start.y) ? SCROLL_STEP : 0;
      if (step === 0) return;
      scroller.scrollBy({ top: step, behavior: "instant" });
      update();
    };
    const control = new AbortController();
    const { signal } = control;
    stop.current?.abort();
    stop.current = control;
    signal.addEventListener("abort", () => cancelAnimationFrame(frame));
    const end = (target: number | null) => {
      control.abort();
      setDrag(null);
      if (dragged.current && target !== null) drop(from, target);
    };

    addEventListener("pointermove", (moved) => {
      if (moved.pointerId !== e.pointerId) return;
      if (!dragged.current && Math.hypot(moved.clientX - start.x, moved.clientY - start.y) < DRAG_START) return;
      if (!dragged.current) frame = requestAnimationFrame(scroll);
      dragged.current = true;
      at = moved.clientY;
      update();
    }, { signal });
    addEventListener("pointerup", (up) => { if (up.pointerId === e.pointerId) end(over); }, { signal });
    addEventListener("pointercancel", (gone) => { if (gone.pointerId === e.pointerId) end(null); }, { signal });
    addEventListener("keydown", (key) => { if (key.key === "Escape") end(null); }, { signal });
  }

  return (
    <>
      <p className={styles.moveStatus} role="status">{status}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <ul ref={list} className={styles.rows} aria-busy={pending} data-dragging={drag !== null || undefined}
        onPointerDown={grab}
        // A drag must not open the days
        onClickCapture={(e) => { if (dragged.current) { e.preventDefault(); e.stopPropagation(); dragged.current = false; } }}
        // A long press on the picture would open a menu
        onContextMenu={(e) => { if ((e.target as Element).closest("[data-grip]")) e.preventDefault(); }}>
        {shown.map(({ slot, day, meal, changed }, i) => (
          <li key={`${slot.date} ${slot.mealTime}`} className={styles.dayRow} data-changed={changed || undefined}
            data-dragged={drag?.from === i || undefined} data-over={drag?.over === i || undefined}
            style={drag?.from === i ? { transform: `translateY(${drag.dy}px)` } : undefined}>
            {day}
            {meal ? (
              <>
                <button type="button" className={styles.grip} data-grip aria-label={messages.cards.changeDay(meal.name)}
                  onClick={() => { if (!pending) setPicking(i); }}>
                  {meal.picture}<span><Icon name="grip" size={16} /></span>
                </button>
                {meal.text}
              </>
            ) : <span className={styles.empty}>{messages.cards.empty}</span>}
          </li>
        ))}
      </ul>
      {picking !== null && (
        <Sheet label={messages.cards.eatOn} compact onClose={() => setPicking(null)}>
          <CloseSheetButton />
          <DayPicker current={picking} slots={rows.map(({ slot, meal }) => ({ ...slot, dish: meal?.name ?? null }))}
            onPick={(to) => { setPicking(null); drop(picking, to); }} />
        </Sheet>
      )}
    </>
  );
}
