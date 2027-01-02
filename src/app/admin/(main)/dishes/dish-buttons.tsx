"use client";

import { useRouter } from "next/navigation";
import { send } from "@/api/client";
import { Icon } from "@/components/icon";
import { shopText } from "@/lib/i18n/shop-ja";
import styles from "../../shop.module.css";
import { useAsk } from "../../use-ask";

const t = shopText.dishes;

export function AddDish() {
  const router = useRouter();
  const { ask, pending, result } = useAsk();
  const add = async () => {
    const { ids } = await send("POST /shop/dishes", { body: { dishes: [{ name: t.untitled }] } });
    router.push(`/admin/dishes/${ids[0]}`);
  };
  return (
    <div>
      <button className={styles.dark} disabled={pending} onClick={() => ask(add)}><Icon name="add" />{t.add}</button>
      {result && !result.ok && <p className="error" role="alert">{result.message}</p>}
    </div>
  );
}

export function StatusButton({ id, name, selling }: { id: string; name: string; selling: boolean }) {
  const { ask, pending, result } = useAsk();
  const label = selling ? t.stop : t.sell;
  const change = async () => { await send("POST /shop/dishes/changes", { body: { changes: [{ id, set: { status: selling ? "stopped" : "published" } }] } }); };
  return (
    <>
      <button disabled={pending} aria-label={`${name} ${label}`} onClick={() => ask(change)}>{label}</button>
      {result && !result.ok && <p className="error" role="alert">{result.message}</p>}
    </>
  );
}
