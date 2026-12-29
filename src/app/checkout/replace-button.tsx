"use client";

import { useState, useTransition } from "react";
import { useMessages } from "@/lib/i18n/client";
import type { DateString } from "@/lib/types";
import { replace } from "./actions";

/** Takes the suggested meal instead of one that cannot be ordered */
export function ReplaceButton({ proposalId, date, offerIds, name }: {
  proposalId: string; date: DateString; offerIds: string[]; name: string;
}) {
  const m = useMessages().checkout;
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form action={() => start(async () => setError(await replace(proposalId, date, offerIds)))}>
      <button className="chip" disabled={pending} aria-label={m.replaceWith(name)}>{m.replace}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
