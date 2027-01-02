"use client";

import { useEffect, useTransition } from "react";
import { shopText } from "@/lib/i18n/shop-ja";
import { markSeen, moveOn } from "../../order-actions";

/** Opening the orders reads them. Waits a little, so that the message about new ones can be read */
export function MarkSeen() {
  useEffect(() => {
    const timer = setTimeout(() => { markSeen().catch(() => {}); }, 5000);
    return () => clearTimeout(timer);
  }, []);
  return null;
}

export function MoveButton({ number, ids, to }: { number: string; ids: string[]; to: "shipped" | "received" }) {
  const [pending, start] = useTransition();
  const label = to === "shipped" ? shopText.orders.ship : shopText.orders.deliver;
  return <button disabled={pending} aria-label={`${number} ${label}`} onClick={() => start(() => moveOn(ids, to))}>{label}</button>;
}
