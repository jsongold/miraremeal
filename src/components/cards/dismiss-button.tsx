"use client";

import { useActionState } from "react";
import styles from "./cards.module.css";

/** 失敗したときだけ、画面に出す文を返す */
export type DismissAction = (proposalId: string) => Promise<string | null>;

export function DismissButton({ proposalId, action }: { proposalId: string; action: DismissAction }) {
  const [error, submit, pending] = useActionState<string | null>(() => action(proposalId), null);
  return (
    <form action={submit}>
      <button className={styles.dismiss} disabled={pending}>{pending ? "見送っています…" : "今週は見送る"}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
