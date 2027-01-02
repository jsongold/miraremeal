"use client";

import { useActionState } from "react";
import { useAsk } from "@/api/use-ask";
import { useMessages } from "@/lib/i18n/client";

/** Puts the dishes of a saved plan in the week, or only takes the plan off the list */
export function PlanButton({ id, use = false, label, name }: { id: string; use?: boolean; label: string; name?: string }) {
  const m = useMessages().orders;
  const ask = useAsk();
  const words = { ...m.failures, failed: m.changeFailed };
  const [error, act, pending] = useActionState<string | null>(() => (use
    ? ask("POST /week/plans/:id", { params: { id } }, words)
    : ask("POST /plans/:id/saved", { params: { id }, body: { saved: false } }, words)), null);
  return (
    <form action={act}>
      <button className="chip" disabled={pending} aria-label={name}>{label}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
