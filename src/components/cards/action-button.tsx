"use client";

import { useActionState } from "react";
import { useAsk } from "@/api/use-ask";
import { useMessages } from "@/lib/i18n/client";
import { Icon } from "../icon";
import styles from "./cards.module.css";

/** Saves or unsaves a plan */
export function SaveButton({ id, saved }: { id: string; saved: boolean }) {
  const { cards: m, chat } = useMessages();
  const ask = useAsk();
  const [error, save, pending] = useActionState<string | null>(
    () => ask("POST /plans/:id/saved", { params: { id }, body: { saved: !saved } }, { ...m.failures, failed: chat.changeFailed }), null);
  return (
    <form action={save}>
      <button className={styles.save} aria-pressed={saved} disabled={pending}
        aria-label={saved ? m.saved : m.save}>
        <Icon name="heart" size={24} />
      </button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
