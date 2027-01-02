import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { shopText } from "@/lib/i18n/shop-ja";
import { listAllergens } from "@/lib/preferences";
import { requireShop } from "@/lib/shop";
import styles from "../../shop.module.css";
import { Scanner } from "./scanner";

export const metadata: Metadata = { title: shopText.handover.title };

export default async function HandoverPage() {
  await requireShop();
  return (
    <main className={styles.page}>
      <header className={styles.head}>
        <Link href="/shop/orders" aria-label={shopText.back} className="round"><Icon name="back" /></Link><h1>{shopText.handover.title}</h1>
      </header>
      <Scanner allergens={await listAllergens("ja")} />
    </main>
  );
}
