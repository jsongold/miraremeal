"use client";

import Link from "next/link";
import { useMessages } from "@/lib/i18n/client";
import { Icon } from "./icon";

const TABS = [
  { id: "chat", icon: "chat", href: "/chat" },
  { id: "search", icon: "search", href: "/search" },
  { id: "orders", icon: "bag", href: null },
  { id: "me", icon: "person", href: "/me" },
] as const;

/** 下のタブ。まだ作っていない画面は押せない */
export function TabBar({ current }: { current: (typeof TABS)[number]["id"] }) {
  const m = useMessages().nav;
  return (
    <nav className="tab-bar" aria-label={m.label}>
      {TABS.map(({ id, icon, href }) =>
        href ? (
          <Link key={id} href={href} aria-current={id === current ? "page" : undefined}>
            <Icon name={icon} />
            {m[id]}
          </Link>
        ) : (
          <span key={id} aria-disabled="true">
            <Icon name={icon} />
            {m[id]}
          </span>
        ),
      )}
    </nav>
  );
}
