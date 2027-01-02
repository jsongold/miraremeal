"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icon";
import { shopText } from "@/lib/i18n/shop-ja";
import styles from "../shop.module.css";

const ITEMS = [["orders", "bag"], ["chat", "chat"], ["dishes", "dish"], ["plans", "calendar"], ["sales", "sales"], ["settings", "shop"]] as const;

export function ShopNav({ name, newOrders }: { name: string; newOrders: number }) {
  const path = usePathname();
  return (
    <nav className={styles.nav} aria-label={shopText.nav.label}>
      <b>{name}</b>
      {ITEMS.map(([key, icon]) => (
        <Link key={key} href={`/admin/${key}`} aria-current={path.startsWith(`/admin/${key}`) ? "page" : undefined}>
          <Icon name={icon} />{shopText.nav[key]}
          {key === "orders" && newOrders > 0 && <span className={styles.badge} aria-label={shopText.orders.newCount(newOrders)}>{newOrders}</span>}
        </Link>
      ))}
    </nav>
  );
}
