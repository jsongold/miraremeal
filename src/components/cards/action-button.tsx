"use client";

import { unstable_rethrow } from "next/navigation";
import { useActionState } from "react";
import { useMessages } from "@/lib/i18n/client";
import { Icon } from "../icon";
import styles from "./cards.module.css";

/** Returns a message to show only when it fails */
export type CardActions = {
  dismiss: (proposalId: string) => Promise<string | null>;
  save: (proposalId: string, saved: boolean) => Promise<string | null>;
};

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

export function DismissButton({ proposalId, action }: { proposalId: string; action: CardActions["dismiss"] }) {
  const m = useMessages().cards;
  const [error, run, pending] = useCardAction();
  return (
    <form action={() => run(() => action(proposalId))}>
      <button className={styles.save} disabled={pending} aria-label={m.dismiss}><Icon name="close" size={24} /></button>
      <Failed message={error} />
    </form>
  );
}

/** Stores the plan on the card and opens its review */
export function ReviewButton({ action, children }: { action: () => Promise<string | null>; children: React.ReactNode }) {
  const [error, run, pending] = useCardAction();
  return (
    <form action={() => run(action)}>
      <button className="button" disabled={pending}>{children}</button>
      <Failed message={error} />
    </form>
  );
}

/** Puts an item in the suggestion. The reply is in the chat */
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

/** name tells the buttons apart for screen readers when a screen has several */
export function SaveButton({ id, saved, action, name, small }: {
  id: string; saved: boolean; action: SaveAction; name?: string; small?: boolean;
}) {
  const m = useMessages().cards;
  const [error, run, pending] = useCardAction();
  return (
    <form action={() => run(() => action(id, !saved))}>
      <button className={small ? styles.saveSmall : styles.save} aria-pressed={saved} disabled={pending}
        aria-label={[name, saved ? m.saved : m.save].filter(Boolean).join(" ")}>
        <Icon name="heart" size={small ? 20 : 24} />
      </button>
      <Failed message={error} />
    </form>
  );
}
