import type { Metadata } from "next";
import { shopText } from "@/lib/i18n/shop-ja";
import { getShopDetails, requireShop } from "@/lib/shop";
import { countNewOrders } from "@/lib/shop-orders";
import styles from "../shop.module.css";
import { ShopNav } from "./shop-nav";

export const metadata: Metadata = { title: { default: shopText.title, template: `%s | ${shopText.title}` } };

export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  const { providerId, userId } = await requireShop();
  const [{ name }, newOrders] = await Promise.all([getShopDetails(providerId), countNewOrders(userId)]);
  return (
    <div className={styles.shop} data-shop>
      <ShopNav name={name} newOrders={newOrders} />
      <div className={styles.main}>{children}</div>
    </div>
  );
}
