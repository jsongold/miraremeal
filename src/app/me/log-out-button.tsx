"use client";

import { useState, useTransition } from "react";
import { useAsk } from "@/api/use-ask";
import { useMessages } from "@/lib/i18n/client";

export function LogOutButton({ className }: { className: string | undefined }) {
  const messages = useMessages();
  const ask = useAsk();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <button type="button" className={className} disabled={pending}
        onClick={() => start(async () => setError(await ask("POST /logout", {}, { failed: messages.chat.changeFailed })))}>{messages.me.logOut}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );
}
