"use client";

import { unstable_rethrow } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { changePreferences } from "@/app/chat/actions";
import { useMessages } from "@/lib/i18n/client";
import { METHODS } from "@/lib/options";
import type { Method } from "@/lib/types";
import styles from "./search.module.css";

/** How dishes may be received. Saved, and used in Plan and Orders too. None means both are fine */
export function ReceiveChoice({ receive, children }: { receive: Method[]; /** Beside it */ children: React.ReactNode }) {
  const messages = useMessages();
  const m = messages.search;
  const [shown, show] = useOptimistic(receive);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function toggle(way: Method) {
    const next = METHODS.filter((other) => shown.includes(other) !== (other === way));
    startTransition(async () => {
      show(next);
      let message: string | null;
      try {
        message = await changePreferences({ receive: next });
      } catch (thrown) {
        unstable_rethrow(thrown);
        message = messages.chat.networkError;
      }
      startTransition(() => setError(message));
    });
  }

  return (
    <>
      <div className={styles.saved}>
        <div role="group" aria-label={m.receive}>
          {METHODS.map((way) => (
            <button key={way} type="button" className="chip" aria-pressed={shown.includes(way)} onClick={() => toggle(way)}>{m.methods[way]}</button>
          ))}
        </div>
        {children}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );
}
