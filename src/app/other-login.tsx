"use client";

import { useState, useTransition } from "react";
import { send } from "@/api/client";
import { useMessages } from "@/lib/i18n/client";
import { loginPath } from "@/lib/next-path";

/** Logs out, and logs in again for the same page */
export function OtherLogin() {
  const messages = useMessages();
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const change = () => start(async () => {
    try {
      await send("POST /logout");
      window.location.assign(loginPath(location.pathname + location.search));
    } catch {
      setFailed(true);
    }
  });
  return (
    <>
      <button className="button" disabled={pending} onClick={change}>{messages.app.otherLogin}</button>
      {failed && <p className="error" role="alert">{messages.chat.changeFailed}</p>}
    </>
  );
}
