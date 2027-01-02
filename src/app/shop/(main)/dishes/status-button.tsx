"use client";

import { useState, useTransition } from "react";
import { shopText } from "@/lib/i18n/shop-ja";
import { setDishStatus } from "../../actions";

export function StatusButton({ id, name, selling }: { id: string; name: string; selling: boolean }) {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const label = selling ? shopText.dishes.stop : shopText.dishes.sell;
  return (
    <>
      <button disabled={pending} aria-label={`${name} ${label}`} onClick={() => start(async () => {
        const result = await setDishStatus(id, !selling).catch(() => ({ ok: false as const, message: shopText.failed }));
        setError(result.ok ? "" : result.message);
      })}>{label}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );
}
