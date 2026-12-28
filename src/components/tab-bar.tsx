"use client";

import Link from "next/link";
import { useMessages } from "@/lib/i18n/client";
import { Icon } from "./icon";

const TABS = [
  { id: "chat", icon: "chat", href: "/chat" },
  { id: "search", icon: "search", href: "/search" },
  { id: "orders", icon: "bag", href: "/orders" },
  { id: "me", icon: "person", href: "/me" },
] as const;

/** Tabs at the bottom */
export function TabBar({ current }: { current: (typeof TABS)[number]["id"] }) {
  const m = useMessages().nav;
  return (
    <nav className="tab-bar" aria-label={m.label}>
      {TABS.map(({ id, icon, href }) => (
        <Link key={id} href={href} aria-current={id === current ? "page" : undefined}>
          <Icon name={icon} />
          {m[id]}
        </Link>
      ))}
    </nav>
  );
}
