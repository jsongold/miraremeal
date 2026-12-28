"use client";

import { unstable_rethrow } from "next/navigation";
import { useActionState } from "react";
import { useMessages } from "@/lib/i18n/client";
import { Icon } from "../icon";
import styles from "./cards.module.css";

function useCardAction() {
  const m = useMessages().chat;
  return useActionState<string | null, () => Promise<string | null>>(async (_, work) => {
    try {
      return await work();
    } catch (error) {
      unstable_rethrow(error);
      return m.networkError;
    }
  }, null);
}

const Failed = ({ message }: { message: string | null }) =>
  message && <p className="error" role="alert">{message}</p>;

/** Puts an item in the suggestion. Each action returns a message to show only when it fails */
export function CartButton({ offerId, action, className, label, children }: {
  offerId: string; action: (offerId: string) => Promise<string | null>; className: string | undefined; label?: string; children: React.ReactNode;
}) {
  const [error, run, pending] = useCardAction();
  return (
    <form action={() => run(() => action(offerId))}>
      <button className={className} disabled={pending} aria-label={label}>{children}</button>
      <Failed message={error} />
    </form>
  );
}

/** Saves or unsaves a plan or item */
export type SaveAction = (id: string, saved: boolean) => Promise<string | null>;

/** Removes it from the saved list */
export function UnsaveButton({ id, name, action }: { id: string; name: string; action: SaveAction }) {
  const m = useMessages().orders;
  const [error, run, pending] = useCardAction();
  return (
    <form action={() => run(() => action(id, false))}>
      <button className="chip" disabled={pending} aria-label={m.removeNamed(name)}>{m.remove}</button>
      <Failed message={error} />
    </form>
  );
}

export function SaveButton({ id, saved, action }: { id: string; saved: boolean; action: SaveAction }) {
  const m = useMessages().cards;
  const [error, run, pending] = useCardAction();
  return (
    <form action={() => run(() => action(id, !saved))}>
      <button className={styles.save} aria-pressed={saved} disabled={pending}
        aria-label={saved ? m.saved : m.save}>
        <Icon name="heart" size={24} />
      </button>
      <Failed message={error} />
    </form>
  );
}
