import type { Metadata } from "next";
import { listDishes } from "@/lib/dishes";
import { shopText } from "@/lib/i18n/shop-ja";
import { listClosures, listFees, listPlans, makeOffers } from "@/lib/plans";
import { requireShop } from "@/lib/shop";
import styles from "../../shop.module.css";
import { Closures, Fees } from "./fees-and-closures";
import { Plans } from "./plans";

export const metadata: Metadata = { title: shopText.plans.title };

export default async function PlansPage() {
  const { providerId } = await requireShop();
  await makeOffers(providerId);
  const [plans, dishes, fees, closures] = await Promise.all(
    [listPlans(providerId), listDishes(providerId), listFees(providerId), listClosures(providerId)]);
  return (
    <main className={styles.page}>
      <header className={styles.head}><h1>{shopText.plans.title}</h1></header>
      <p className="muted">{shopText.plans.ahead}</p>
      <Plans plans={plans} dishes={dishes.filter((d) => d.status !== "stopped").map(({ id, name, storageId }) => ({ id, name, storageId }))} />
      <Fees fees={fees} />
      <Closures closures={closures} />
    </main>
  );
}
