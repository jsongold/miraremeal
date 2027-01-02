"use client";

import Link from "next/link";
import { useMessages } from "@/lib/i18n/client";
import { Icon } from "./icon";

/** Stays at the bottom. The left button opens the chat over the screen, and the right one opens the order */
export function HomeBar({ current, inOrder, unread, conditions = "", floating = false, children }: {
  current: "search" | "orders" | "me";
  /** How many dishes are in Orders */
  inOrder: number;
  /** New messages from the app */
  unread: number;
  /** What the chat picks from, as in the address of the search */
  conditions?: string;
  /** Lies over the end of the list instead of below it */
  floating?: boolean;
  /** Instead of the way to the search panel */
  children?: React.ReactNode;
}) {
  const { nav, inbox, find, orders } = useMessages();
  return (
    <nav className="home-bar" data-floating={floating || undefined} aria-label={nav.label}>
      <Link href={`/chat${conditions}`} scroll={false} aria-label={`${nav.chat}${unread > 0 ? ` ${inbox.unread(unread)}` : ""}`}>
        <Icon name="chat" size={24} />{unread > 0 && <b>{unread}</b>}
      </Link>
      {children || <Link href="/find" scroll={false}><Icon name="search" size={24} />{find.open}</Link>}
      <Link href="/orders" aria-label={`${nav.orders} ${orders.placed(inOrder)}`} aria-current={current === "orders" ? "page" : undefined}>
        <Icon name="bag" size={24} />{inOrder > 0 && <b>{inOrder}</b>}
      </Link>
    </nav>
  );
}
