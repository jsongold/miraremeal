"use client";

import { unstable_rethrow } from "next/navigation";
import { useActionState } from "react";
import { useMessages } from "@/lib/i18n/client";
import type { Priority } from "@/lib/types";
import { Icon } from "../icon";
import styles from "./cards.module.css";

/** 失敗したときだけ、画面に出す文を返す */
export type CardActions = {
  dismiss: (proposalId: string) => Promise<string | null>;
  save: (proposalId: string, saved: boolean) => Promise<string | null>;
  tune: (proposalId: string, by: Priority) => Promise<string | null>;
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
      <button className={styles.dismiss} disabled={pending}>{pending ? m.dismissing : m.dismiss}</button>
      <Failed message={error} />
    </form>
  );
}

/** 週全体の、安く、質を上げる、手間を減らす。結果の文は、カードの notice に出る */
export function TuneButtons({ proposalId, action, notice }: {
  proposalId: string; action: CardActions["tune"]; notice: string | null;
}) {
  const m = useMessages();
  const [error, run, pending] = useCardAction();
  return (
    <>
      <form className={styles.tunings} role="group" aria-label={m.cards.tune}>
        {(["price", "quality", "ease"] as const).map((by) => (
          <button key={by} className={styles.tuning} aria-disabled={pending}
            formAction={() => { if (!pending) run(() => action(proposalId, by)); }}>
            {m.cards.tunings[by]}
          </button>
        ))}
      </form>
      <div role="status">
        {pending ? <p className={styles.notice}>{m.chat.tuning}</p> : notice && !error && <p className={styles.notice}>{notice}</p>}
      </div>
      <Failed message={error} />
    </>
  );
}

export function SaveButton({ proposalId, saved, action }: {
  proposalId: string; saved: boolean; action: CardActions["save"];
}) {
  const m = useMessages().cards;
  const [error, run, pending] = useCardAction();
  return (
    <form action={() => run(() => action(proposalId, !saved))}>
      <button className={styles.save} aria-pressed={saved} disabled={pending}
        aria-label={saved ? m.saved : m.save}>
        <Icon name="bookmark" size={24} />
      </button>
      <Failed message={error} />
    </form>
  );
}
