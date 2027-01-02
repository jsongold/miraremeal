"use client";

import { useOptimistic, useState, useTransition } from "react";
import { useAsk } from "@/api/use-ask";
import { useMessages } from "@/lib/i18n/client";
import { Icon } from "./icon";

/** Likes a dish or takes the like back */
export function LikeButton({ menuId, name, liked, className, text }: {
  menuId: string; name: string; liked: boolean; className: string | undefined; /** Beside the heart */ text?: string;
}) {
  const messages = useMessages();
  const ask = useAsk();
  const [on, show] = useOptimistic(liked);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function toggle() {
    startTransition(async () => {
      show(!on);
      const message = await ask("POST /likes/:id", { params: { id: menuId }, body: { liked: !on } }, { failed: messages.orders.saveFailed });
      startTransition(() => setError(message));
    });
  }

  return (
    <>
      <button type="button" className={className} aria-pressed={on}
        aria-label={text ? undefined : messages.search.like(name)} onClick={toggle}>
        <Icon name="heart" />{text}
      </button>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );
}
