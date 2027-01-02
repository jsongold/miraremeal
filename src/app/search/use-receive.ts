"use client";

import { useOptimistic, useState, useTransition } from "react";
import { useAsk } from "@/api/use-ask";
import { useMessages } from "@/lib/i18n/client";
import type { Method } from "@/lib/types";

export const WAYS = [{ way: null, icon: "dish" }, { way: "delivery", icon: "truck" }, { way: "pickup", icon: "shop" }] as const;

/** How to receive. Saved, and used in Chat and Orders too. No way means both are fine */
export function useReceive(receive: Method[]) {
  const messages = useMessages();
  const ask = useAsk();
  const [way, show] = useOptimistic<Method | null>(receive.length === 1 ? receive[0]! : null);
  const [saving, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function choose(next: Method | null) {
    startTransition(async () => {
      show(next);
      const message = await ask("POST /preferences", { body: { change: { receive: next ? [next] : [] } } }, messages.preferences);
      startTransition(() => setError(message));
    });
  }
  return { way, choose, saving, error };
}
