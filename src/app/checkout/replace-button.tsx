"use client";

import { useState, useTransition } from "react";
import { useAsk } from "@/api/use-ask";
import { useMessages } from "@/lib/i18n/client";
import type { DateString } from "@/lib/types";

/** Takes the suggested meal instead of one that cannot be ordered */
export function ReplaceButton({ proposalId, date, offerIds, name }: {
  proposalId: string; date: DateString; offerIds: string[]; name: string;
}) {
  const { checkout: m, cards } = useMessages();
  const ask = useAsk();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form action={() => start(async () => setError(await ask("POST /plans/:id/meals/:date", { params: { id: proposalId, date }, body: { offerIds } },
      { ...cards.failures, noPreferences: m.noPreferences, failed: m.failed }, { login: `/login?plan=${proposalId}` })))}>
      <button className="chip" disabled={pending} aria-label={m.replaceWith(name)}>{m.replace}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
