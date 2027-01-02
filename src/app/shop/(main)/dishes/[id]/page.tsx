import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icon";
import { missingOf } from "@/lib/dish-fields";
import { getDish } from "@/lib/dishes";
import { shopText } from "@/lib/i18n/shop-ja";
import { isId } from "@/lib/ids";
import { listAllergens } from "@/lib/preferences";
import { requireShop } from "@/lib/shop";
import styles from "../../../shop.module.css";
import { StatusButton } from "../status-button";
import { listAffected } from "@/lib/refunds";
import { CannotProvide } from "./cannot-provide";
import { DishForm } from "./dish-form";

export const metadata: Metadata = { title: shopText.dishes.title };

export default async function DishPage({ params }: PageProps<"/shop/dishes/[id]">) {
  const [{ providerId, userId }, { id }] = await Promise.all([requireShop(), params]);
  const dish = isId(id) ? await getDish(providerId, id) : null;
  if (!dish) notFound();
  const missing = missingOf(dish);
  return (
    <main className={styles.page}>
      <header className={styles.head}>
        <Link href="/shop/dishes" aria-label={shopText.back} className="round"><Icon name="back" /></Link>
        <h1>{dish.name}</h1>
        <span className={styles.status} data-status={dish.status}>{shopText.dishes.status[dish.status]}</span>
        {(dish.status === "published" || missing.length === 0) && <StatusButton id={dish.id} name={dish.name} selling={dish.status === "published"} />}
      </header>
      {missing.length > 0 && <p className={styles.notice}>{shopText.dishes.missing(missing.map((f) => shopText.fields[f]).join("、"))}</p>}
      <DishForm key={dish.id} dish={dish} allergens={await listAllergens("ja")} />
      <CannotProvide affected={await listAffected({ providerId, userId }, id)} />
    </main>
  );
}
