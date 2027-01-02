"use client";

import { useState, useTransition } from "react";
import { useMessages } from "@/lib/i18n/client";
import type { Outcome } from "@/lib/payments/gateway";
import styles from "./checkout.module.css";

export function PayButton({ action, label, isMock, canChoose }: {
  action: (outcome: Outcome) => Promise<string>; label: string; isMock: boolean; canChoose: boolean;
}) {
  const m = useMessages().checkout;
  const [outcome, setOutcome] = useState<Outcome>("success");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <>
      {canChoose && (
        <label className={styles.outcome}>{m.outcome}
          <select value={outcome} onChange={(event) => setOutcome(event.target.value as Outcome)}>
            {(["success", "failure", "pending"] as const).map((o) => <option key={o} value={o}>{m.outcomes[o]}</option>)}
          </select>
        </label>
      )}
      <button type="button" className="button" disabled={pending}
        onClick={() => start(async () => setError((await action(outcome).catch(() => m.payFailures.failed)) ?? ""))}>{label}</button>
      {error && <p className="error" role="alert">{error}</p>}
      {isMock && <p className="muted">{m.mock}{!canChoose && ` ${m.outside}`}</p>}
    </>
  );
}
