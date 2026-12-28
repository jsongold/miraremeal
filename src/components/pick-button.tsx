"use client";

import { unstable_rethrow } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { saveItem } from "@/app/items/actions";
import { useMessages } from "@/lib/i18n/client";
import { Icon } from "./icon";

/** Puts a dish in the order without a day, or takes it out. Shows + or a check, and words too if given children */
export function PickButton({ menuId, name, picked, className, children }: {
  menuId: string; name: string; picked: boolean; className: string | undefined;
  /** Shown while not picked, and while picked */
  children?: readonly [string, string];
}) {
  const messages = useMessages();
  const [on, show] = useOptimistic(picked);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function toggle() {
    startTransition(async () => {
      show(!on);
      let message: string | null;
      try {
        message = await saveItem(menuId, !on);
      } catch (thrown) {
        unstable_rethrow(thrown);
        message = messages.chat.networkError;
      }
      startTransition(() => setError(message));
    });
  }

  return (
    <>
      <button type="button" className={className} aria-pressed={on} disabled={pending}
        aria-label={children ? undefined : messages.search.pick(name)} onClick={toggle}>
        <Icon name={on ? "check" : "add"} />{children?.[on ? 1 : 0]}
      </button>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );
}
