"use client";

import { useState, useTransition } from "react";
import { useAsk } from "@/api/use-ask";
import { useMessages } from "@/lib/i18n/client";

export function RepriceButton({ proposalId }: { proposalId: string }) {
  const m = useMessages().checkout;
  const ask = useAsk();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form action={() => start(async () => setError(await ask("POST /plans/:id/reprice", { params: { id: proposalId } },
      { stale: m.stale, failed: m.failed }, { login: `/login?plan=${proposalId}` })))}>
      <button className="button" disabled={pending}>{m.reprice}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
