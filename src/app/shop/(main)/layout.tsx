import type { Metadata } from "next";
import { read } from "@/api/page";
import { shopText } from "@/lib/i18n/shop-ja";
import styles from "../shop.module.css";
import { ShopNav } from "./shop-nav";

export const metadata: Metadata = { title: { default: shopText.title, template: `%s | ${shopText.title}` } };

export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  const { name, newOrders } = await read("GET /shop");
  return (
    <div className={styles.shop} data-shop>
      <ShopNav name={name} newOrders={newOrders} />
      <div className={styles.main}>{children}</div>
    </div>
  );
}
