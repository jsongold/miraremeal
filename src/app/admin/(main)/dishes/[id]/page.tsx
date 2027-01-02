import type { Metadata } from "next";
import Link from "next/link";
import { read } from "@/api/page";
import { Icon } from "@/components/icon";
import { missingOf } from "@/lib/dish-fields";
import { shopText } from "@/lib/i18n/shop-ja";
import styles from "../../../shop.module.css";
import { StatusButton } from "../dish-buttons";
import { CannotProvide } from "./cannot-provide";
import { DishForm } from "./dish-form";

export const metadata: Metadata = { title: shopText.dishes.title };

export default async function DishPage({ params }: PageProps<"/admin/dishes/[id]">) {
  const [{ dish, affected }, allergens] = await Promise.all([read("GET /shop/dishes/:id", { params: await params }), read("GET /allergens", { query: { locale: "ja" } })]);
  const missing = missingOf(dish);
  return (
    <main className={styles.page}>
      <header className={styles.head}>
        <Link href="/admin/dishes" aria-label={shopText.back} className="round"><Icon name="back" /></Link>
        <h1>{dish.name}</h1>
        <span className={styles.status} data-status={dish.status}>{shopText.dishes.status[dish.status]}</span>
        {(dish.status === "published" || missing.length === 0) && <StatusButton id={dish.id} name={dish.name} selling={dish.status === "published"} />}
      </header>
      {missing.length > 0 && <p className={styles.notice}>{shopText.dishes.missing(missing.map((f) => shopText.fields[f]).join("、"))}</p>}
      <DishForm key={dish.id} dish={dish} allergens={allergens} />
      <CannotProvide affected={affected} />
    </main>
  );
}
