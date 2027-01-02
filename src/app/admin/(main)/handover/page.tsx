import type { Metadata } from "next";
import Link from "next/link";
import { read } from "@/api/page";
import { Icon } from "@/components/icon";
import { shopText } from "@/lib/i18n/shop-ja";
import styles from "../../shop.module.css";
import { Scanner } from "./scanner";

export const metadata: Metadata = { title: shopText.handover.title };

export default async function HandoverPage() {
  // Asked for its access check, as the screen itself has nothing to load
  const [allergens] = await Promise.all([read("GET /allergens"), read("GET /shop")]);
  return (
    <main className={styles.page}>
      <header className={styles.head}>
        <Link href="/admin/orders" aria-label={shopText.back} className="round"><Icon name="back" /></Link><h1>{shopText.handover.title}</h1>
      </header>
      <Scanner allergens={allergens} />
    </main>
  );
}
