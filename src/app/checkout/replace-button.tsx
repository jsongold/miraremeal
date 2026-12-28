"use client";

import { useState, useTransition } from "react";
import { useMessages } from "@/lib/i18n/client";
import type { MealSlot } from "@/lib/types";
import { replace } from "./actions";

/** Takes the suggested meal instead of one that cannot be ordered */
export function ReplaceButton({ proposalId, slot, offerIds, name }: {
  proposalId: string; slot: MealSlot; offerIds: string[]; name: string;
}) {
  const m = useMessages().checkout;
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form action={() => start(async () => setError(await replace(proposalId, slot, offerIds)))}>
      <button className="chip" disabled={pending} aria-label={m.replaceWith(name)}>{m.replace}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
