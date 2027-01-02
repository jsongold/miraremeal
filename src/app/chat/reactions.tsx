"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { useAsk } from "@/api/use-ask";
import { Icon } from "@/components/icon";
import { useMessages } from "@/lib/i18n/client";
import type { Reaction } from "@/lib/inbox";
import styles from "./chat.module.css";

const EMOJI: Record<Reaction, string> = { good: "👍", love: "❤️", yum: "😋", hmm: "🤔", bad: "👎" };

/** An emoji on the edge of a message. It only tells what the user thinks, and changes nothing else */
export function Reactions({ of: key, chosen: stored, conditions }: { /** The message */ of: string; chosen: Reaction | null; conditions: string }) {
  const messages = useMessages();
  const m = messages.inbox;
  const ask = useAsk();
  const [chosen, show] = useOptimistic(stored);
  const [, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  function choose(reaction: Reaction | null) {
    setOpen(false);
    startTransition(async () => {
      show(reaction);
      const message = await ask("POST /inbox/reactions", { body: { key, reaction, conditions } }, { setChanged: messages.plan.setChanged, failed: messages.chat.changeFailed });
      startTransition(() => setError(message));
    });
  }

  return (
    <div ref={box} className={styles.reactions}>
      {open ? (
        <div className={styles.picker} role="group" aria-label={m.react}>
          {(Object.keys(EMOJI) as Reaction[]).map((reaction) => (
            <button key={reaction} type="button" aria-label={m.reactions[reaction]} aria-pressed={chosen === reaction}
              onClick={() => choose(chosen === reaction ? null : reaction)}>{EMOJI[reaction]}</button>
          ))}
        </div>
      ) : (
        <button type="button" className={styles.reaction} aria-expanded={false} data-chosen={chosen ?? undefined}
          aria-label={chosen ? `${m.react}: ${m.reactions[chosen]}` : m.react} onClick={() => setOpen(true)}>
          {chosen ? EMOJI[chosen] : <Icon name="react" size={18} />}
        </button>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
