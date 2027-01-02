"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ApiError } from "@/api/call";
import { send } from "@/api/client";
import { useMessages } from "@/lib/i18n/client";
import { loginPath } from "@/lib/next-path";
import { creditOf } from "@/lib/payments/fee";
import type { ResaleFailure } from "@/lib/resale";

export function ResaleButton({ rightId, price, onSale }: { rightId: string; price: number; onSale: boolean }) {
  const messages = useMessages();
  const m = messages.resale;
  const [asking, setAsking] = useState(false);
  const [failure, setFailure] = useState<ResaleFailure | "failed" | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const change = (offer: boolean) => start(async () => {
    try {
      setFailure((await send("POST /rights/:id/resale", { params: { id: rightId }, body: { offer } })).failure);
      router.refresh();
    } catch (error) {
      if (error instanceof ApiError && error.code === "login") { router.push(loginPath(location.pathname + location.search)); return; }
      setFailure("failed");
    }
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
