"use client";

import { useRouter } from "next/navigation";
import { send } from "@/api/client";
import { shopText } from "@/lib/i18n/shop-ja";
import { loginPath } from "@/lib/next-path";
import { useAsk } from "./use-ask";

export function LogOut() {
  const router = useRouter();
  const { ask, pending, result } = useAsk();
  return (
    <div>
      <button disabled={pending} onClick={() => ask(async () => { await send("POST /logout"); router.replace(loginPath(location.pathname)); })}>{shopText.settings.logOut}</button>
      {result && !result.ok && <p className="error" role="alert">{result.message}</p>}
    </div>
  );
}
