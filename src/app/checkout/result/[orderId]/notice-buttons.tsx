"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { send } from "@/api/client";
import { useMessages } from "@/lib/i18n/client";

/** Stands in for the message of a payment service, in a local environment */
export function NoticeButtons({ orderId }: { orderId: string }) {
  const m = useMessages().checkout;
  const router = useRouter();
  const [pending, start] = useTransition();
  return (["success", "failure"] as const).map((outcome) => (
    <button key={outcome} type="button" className="chip" disabled={pending} onClick={() => start(async () => {
      await send("POST /orders/:id/notice", { params: { id: orderId }, body: { outcome } }).catch(() => {});
      router.refresh();
    })}>{m.result.notice[outcome]}</button>
  ));
}
