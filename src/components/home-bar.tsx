"use client";

import Link from "next/link";
import { useMessages } from "@/lib/i18n/client";
import { Icon } from "./icon";

/** Stays at the bottom. The left button changes between search and chat, and the right one opens the order */
export function HomeBar({ current, inOrder, floating = false, children }: {
  current: "search" | "chat" | "orders" | "me";
  /** How many dishes are in Orders */
  inOrder: number;
  /** Lies over the end of the list instead of below it */
  floating?: boolean;
  /** Instead of the way to the text search */
  children?: React.ReactNode;
}) {
  const { nav, find, orders } = useMessages();
  const other = current === "chat" ? "search" : "chat";
  return (
    <nav className="home-bar" data-floating={floating || undefined} aria-label={nav.label}>
      <Link href={`/${other}`} aria-label={nav[other]}><Icon name={other} size={24} /></Link>
      {children || <Link href="/find"><Icon name="search" size={24} />{find.open}</Link>}
      <Link href="/orders" aria-label={`${nav.orders} ${orders.placed(inOrder)}`} aria-current={current === "orders" ? "page" : undefined}>
        <Icon name="bag" size={24} />{inOrder > 0 && <b>{inOrder}</b>}
      </Link>
    </nav>
  );
}
