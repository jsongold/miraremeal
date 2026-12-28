"use client";

import { useState, useTransition } from "react";
import { useMessages } from "@/lib/i18n/client";
import { reprice } from "./actions";

export function RepriceButton({ proposalId }: { proposalId: string }) {
  const m = useMessages().checkout;
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form action={() => start(async () => setError(await reprice(proposalId)))}>
      <button className="button" disabled={pending}>{m.reprice}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
