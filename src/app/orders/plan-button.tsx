"use client";

import { useState, useTransition } from "react";

/** Does something with a saved plan. The action returns a message to show only when it fails */
export function PlanButton({ id, action, label, name }: {
  id: string; action: (id: string) => Promise<string | null>; label: string; name?: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form action={() => start(async () => setError(await action(id)))}>
      <button className="chip" disabled={pending} aria-label={name}>{label}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
