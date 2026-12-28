"use client";

import { useMessages } from "@/lib/i18n/client";

/** 思わぬ失敗。中身は画面に出さず、サーバーの記録で確かめる */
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
