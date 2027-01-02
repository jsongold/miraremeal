"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { send } from "@/api/client";
import { shopText } from "@/lib/i18n/shop-ja";

/** Opening the orders reads them. Waits a little, so that the message about new ones can be read */
export function MarkSeen() {
  const router = useRouter();
  useEffect(() => {
    const timer = setTimeout(() => { send("POST /shop/orders/seen").then(() => router.refresh(), () => {}); }, 5000);
    return () => clearTimeout(timer);
  }, [router]);
  return null;
}

export function MoveButton({ number, ids, to }: { number: string; ids: string[]; to: "shipped" | "received" }) {
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const router = useRouter();
  const label = to === "shipped" ? shopText.orders.ship : shopText.orders.deliver;
  const move = () => start(async () => {
    try { await send("POST /shop/deliveries", { body: { rightIds: ids, to } }); setFailed(false); router.refresh(); } catch { setFailed(true); }
  });
  return (
    <>
      <button disabled={pending} aria-label={`${number} ${label}`} onClick={move}>{label}</button>
      {failed && <p className="error" role="alert">{shopText.failed}</p>}
    </>
  );
}
