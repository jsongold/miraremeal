"use client";

import { useState } from "react";
import { useMessages } from "@/lib/i18n/client";

export function ShareButton({ url }: { url: string }) {
  const m = useMessages().orders.pickup;
  const [copied, setCopied] = useState(false);
  async function share() {
    try {
      if (navigator.share) { await navigator.share({ title: m.title, url }); return; }
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch { /* The person closed the menu */ }
  }
  return (
    <>
      <button type="button" className="chip" onClick={share}>{m.share}</button>
      <p className="muted" role="status">{copied ? m.shared : m.shareNote}</p>
    </>
  );
}
