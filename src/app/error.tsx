"use client";

import { useMessages } from "@/lib/i18n/client";

/** An unexpected failure. Details stay in the server logs and are not shown */
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  const m = useMessages().app;
  return (
    <main className="notice">
      <h1>{m.broken}</h1>
      <p>{m.brokenLead}</p>
      <button type="button" className="button" onClick={() => retry()}>{m.retry}</button>
    </main>
  );
}
