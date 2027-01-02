import type { Metadata } from "next";
import { read } from "@/api/page";
import { shopText } from "@/lib/i18n/shop-ja";
import styles from "../../shop.module.css";
import { Closures, Fees } from "./fees-and-closures";
import { Plans } from "./plans";

export const metadata: Metadata = { title: shopText.plans.title };

export default async function PlansPage() {
  const { plans, dishes, fees, closures } = await read("GET /shop/plans");
  return (
    <main className={styles.page}>
      <header className={styles.head}><h1>{shopText.plans.title}</h1></header>
      <p className="muted">{shopText.plans.ahead}</p>
      <Plans plans={plans} dishes={dishes} />
      <Fees fees={fees} />
      <Closures closures={closures} />
    </main>
  );
}
