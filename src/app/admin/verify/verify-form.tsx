"use client";

import { useRouter } from "next/navigation";
import { send } from "@/api/client";
import { shopText } from "@/lib/i18n/shop-ja";
import styles from "../shop.module.css";
import { useAsk } from "../use-ask";

export function VerifyForm({ next }: { next: string }) {
  const t = shopText.verify;
  const router = useRouter();
  const { ask, pending, result } = useAsk({}, { wrong: t.wrong, locked: t.locked });
  const verify = (form: FormData) => ask(async () => { await send("POST /second-step", { body: { code: form.get("code") } }); router.replace(next); });
  return (
    <form action={verify} className={styles.stack}>
      <label className={styles.field}>{t.code}
        <input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={8} required autoFocus /></label>
      {result && !result.ok && <p className="error" role="alert">{result.message}</p>}
      <button className="button" disabled={pending}>{t.submit}</button>
    </form>
  );
}
