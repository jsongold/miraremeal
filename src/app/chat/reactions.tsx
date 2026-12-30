"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icon";
import { useMessages } from "@/lib/i18n/client";
import type { Reaction } from "@/lib/inbox";
import { react } from "./actions";
import styles from "./chat.module.css";

const EMOJI: Record<Reaction, string> = { good: "👍", love: "❤️", yum: "😋", hmm: "🤔", bad: "👎" };

/** An emoji on the edge of a message. It only tells what the user thinks, and changes nothing else */
export function Reactions({ of: key, chosen: stored, conditions }: { /** The message */ of: string; chosen: Reaction | null; conditions: string }) {
  const messages = useMessages();
  const m = messages.inbox;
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
      let message: string | null;
      try {
        message = await react(key, reaction, conditions);
      } catch (thrown) {
        unstable_rethrow(thrown);
        message = messages.chat.networkError;
      }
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
