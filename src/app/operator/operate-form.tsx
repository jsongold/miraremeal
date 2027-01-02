"use client";

import type { Key } from "@/api/call";
import { send } from "@/api/client";
import { operatorText as t } from "@/lib/i18n/operator-ja";
import shop from "../admin/shop.module.css";
import { useAsk } from "../admin/use-ask";

const WORDS = { invalid: t.wrong, gone: t.gone, own: t.money.own, nothing: t.payouts.nothing };

/** A form for one thing the operator does, with its result below. The fields are sent by their names */
export function OperateForm({ action, id = "", children }: { action: Key & `POST /operator/${string}`; id?: string; children: React.ReactNode }) {
  const { ask, pending, result } = useAsk({}, WORDS);
  const run = (form: FormData) => ask(async () => {
    const body: Record<string, unknown> = Object.fromEntries(form);
    if (typeof body.amount === "string") body.amount = Number(body.amount.normalize("NFKC"));
    // One choice on the screen says both what kind of thing to stop and which one
    if (action === "POST /operator/stops") [body.scope, body.target] = String(body.target).split(" ");
    await send(action, { params: { id: String(body.id ?? id) }, body });
    return t.done;
  });
  return (
    <form action={run} className={shop.stack} aria-busy={pending}>
      {children}
      {result?.message && <p className={result.ok ? "muted" : "error"} role="status">{result.message}</p>}
    </form>
  );
}
