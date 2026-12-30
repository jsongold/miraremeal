"use client";

import Link from "next/link";
import { useMessages } from "@/lib/i18n/client";
import { Icon } from "./icon";

/** Stays at the bottom. The left button opens the chat over the screen, or goes back to the search from the chat, and the right one opens the order */
export function HomeBar({ current, inOrder, conditions = "", floating = false, children }: {
  current: "search" | "chat" | "orders" | "me";
  /** How many dishes are in Orders */
  inOrder: number;
  /** What the chat picks from, as in the address of the search */
  conditions?: string;
  /** Lies over the end of the list instead of below it */
  floating?: boolean;
  /** Instead of the way to the text search */
  children?: React.ReactNode;
}) {
  const { nav, find, orders } = useMessages();
  const other = current === "chat" ? "search" : "chat";
  return (
    <nav className="home-bar" data-floating={floating || undefined} aria-label={nav.label}>
      <Link href={`/${other}${conditions}`} scroll={false} aria-label={nav[other]}><Icon name={other === "chat" ? "chat" : "arrow"} size={24} /></Link>
      {children || <Link href="/find"><Icon name="search" size={24} />{find.open}</Link>}
      <Link href="/orders" aria-label={`${nav.orders} ${orders.placed(inOrder)}`} aria-current={current === "orders" ? "page" : undefined}>
        <Icon name="bag" size={24} />{inOrder > 0 && <b>{inOrder}</b>}
      </Link>
    </nav>
  );
}
