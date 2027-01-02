"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ApiError } from "@/api/call";
import { send } from "@/api/client";
import { useMessages } from "@/lib/i18n/client";
import { loginPath } from "@/lib/next-path";
import type { Outcome } from "@/lib/payments/gateway";
import styles from "./checkout.module.css";

type Item = { planId: string } | { listingId: string };

/** total is what the person saw and agreed to */
export function PayButton({ item, total, label, isMock, canChoose }: {
  item: Item; total: number; label: string; isMock: boolean; canChoose: boolean;
}) {
  const m = useMessages().checkout;
  const [outcome, setOutcome] = useState<Outcome>("success");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const pay = () => start(async () => {
    try {
      const { orderId } = "planId" in item ? await send("POST /orders", { body: { planId: item.planId, total, outcome } })
        : await send("POST /resale/:id/orders", { params: { id: item.listingId }, body: { total, outcome } });
      router.push(`/checkout/result/${orderId}`);
    } catch (problem) {
      const code = problem instanceof ApiError ? problem.code : "failed";
      if (code === "login") { router.push("planId" in item ? `/login?plan=${item.planId}` : loginPath(location.pathname)); return; }
      const known = code === "changed" || code === "soldOut";
      setError(m.payFailures[known ? code : "failed"]);
      if (known) router.refresh();
    }
  });
  return (
    <>
      {canChoose && (
        <label className={styles.outcome}>{m.outcome}
          <select value={outcome} onChange={(event) => setOutcome(event.target.value as Outcome)}>
            {(["success", "failure", "pending"] as const).map((o) => <option key={o} value={o}>{m.outcomes[o]}</option>)}
          </select>
        </label>
      )}
      <button type="button" className="button" disabled={pending} onClick={pay}>{label}</button>
      {error && <p className="error" role="alert">{error}</p>}
      {isMock && <p className="muted">{m.mock}{!canChoose && ` ${m.outside}`}</p>}
    </>
  );
}
