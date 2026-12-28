"use client";

import { unstable_rethrow } from "next/navigation";
import { useOptimistic, useRef, useState, useTransition } from "react";
import { pickItem } from "@/app/items/actions";
import { useMessages } from "@/lib/i18n/client";
import { MAX_SERVINGS } from "@/lib/options";
import { Icon } from "./icon";

/** Picks a dish, once per tap. With at least one, the number and a button to take one out come before the + */
export function PickButton({ menuId, name, count, className, words, closed = false }: {
  menuId: string; name: string; count: number; className: string | undefined;
  /** Shown on the button for the first one, and for one more */
  words?: readonly [string, string];
  /** Only taking out is possible */
  closed?: boolean;
}) {
  const messages = useMessages();
  const m = messages.search;
  const plus = useRef<HTMLButtonElement>(null);
  const [shown, step] = useOptimistic(count, (now, by: 1 | -1) => Math.min(Math.max(now + by, 0), MAX_SERVINGS));
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  // Every tap is sent on its own and in order, so tapping fast ends at the right number
  function change(by: 1 | -1) {
    startTransition(async () => {
      step(by);
      let message: string | null;
      try {
        message = await pickItem(menuId, by > 0);
      } catch (thrown) {
        unstable_rethrow(thrown);
        message = messages.chat.networkError;
      }
      startTransition(() => setError(message));
    });
  }

  return (
    <>
      <div className={className}>
        {shown > 0 && (
          <>
            <button type="button" aria-label={m.fewer(name)}
              onClick={() => { if (shown === 1) plus.current?.focus(); change(-1); }}><Icon name="remove" /></button>
            <span role="status">{shown}</span>
          </>
        )}
        <button ref={plus} type="button" className={words && "button"} disabled={closed || shown >= MAX_SERVINGS}
          aria-label={words ? undefined : shown > 0 ? m.more(name) : m.pick(name)} onClick={() => change(1)}>
          <Icon name="add" />{words?.[shown > 0 ? 1 : 0]}
        </button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );
}
