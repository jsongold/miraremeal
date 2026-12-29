"use client";

import { unstable_rethrow } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { likeItem } from "@/app/items/actions";
import { useMessages } from "@/lib/i18n/client";
import { Icon } from "./icon";

/** Likes a dish or takes the like back */
export function LikeButton({ menuId, name, liked, className, text }: {
  menuId: string; name: string; liked: boolean; className: string | undefined; /** Beside the heart */ text?: string;
}) {
  const messages = useMessages();
  const [on, show] = useOptimistic(liked);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function toggle() {
    startTransition(async () => {
      show(!on);
      let message: string | null;
      try {
        message = await likeItem(menuId, !on);
      } catch (thrown) {
        unstable_rethrow(thrown);
        message = messages.chat.networkError;
      }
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
