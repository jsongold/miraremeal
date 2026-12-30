"use client";

import { unstable_rethrow } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { changePreferences } from "@/app/chat/actions";
import { useMessages } from "@/lib/i18n/client";
import type { Method } from "@/lib/types";

export const WAYS = [{ way: null, icon: "dish" }, { way: "delivery", icon: "truck" }, { way: "pickup", icon: "shop" }] as const;

/** How to receive. Saved, and used in Chat and Orders too. No way means both are fine */
export function useReceive(receive: Method[]) {
  const messages = useMessages();
  const [way, show] = useOptimistic<Method | null>(receive.length === 1 ? receive[0]! : null);
  const [saving, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function choose(next: Method | null) {
    startTransition(async () => {
      show(next);
      let message: string | null;
      try {
        message = await changePreferences({ receive: next ? [next] : [] });
      } catch (thrown) {
        unstable_rethrow(thrown);
        message = messages.chat.networkError;
      }
      startTransition(() => setError(message));
    });
  }
  return { way, choose, saving, error };
}
