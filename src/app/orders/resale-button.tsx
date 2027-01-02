"use client";

import { useState, useTransition } from "react";
import { useMessages } from "@/lib/i18n/client";
import { creditOf } from "@/lib/payments/fee";
import type { ResaleFailure } from "@/lib/resale";
import { changeResale } from "./resale-actions";

export function ResaleButton({ rightId, price, onSale }: { rightId: string; price: number; onSale: boolean }) {
  const messages = useMessages();
  const m = messages.resale;
  const [asking, setAsking] = useState(false);
  const [failure, setFailure] = useState<ResaleFailure | "failed" | null>(null);
  const [pending, start] = useTransition();
  const change = (offer: boolean) => start(async () => {
    setFailure(await changeResale(rightId, offer).catch(() => "failed" as const));
    setAsking(false);
  });
  return (
    <div>
      {onSale ? <button type="button" className="chip" disabled={pending} onClick={() => change(false)}>{m.withdraw}</button>
        : !asking ? <button type="button" className="chip" onClick={() => setAsking(true)}>{m.offer}</button>
        : (
          <>
            <p>{m.ask(messages.yen(creditOf(price)))}</p>
            <button type="button" className="chip" disabled={pending} onClick={() => change(true)}>{m.confirm}</button>{" "}
            <button type="button" className="chip" disabled={pending} onClick={() => setAsking(false)}>{m.cancel}</button>
          </>
        )}
      {failure && <p className="error" role="alert">{m.failures[failure]}</p>}
    </div>
  );
}
