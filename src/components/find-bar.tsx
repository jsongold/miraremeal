"use client";

import Link from "next/link";
import { useMessages } from "@/lib/i18n/client";
import { BackButton } from "./back-button";

const WAYS = [{ id: "search", href: "/find" }, { id: "chat", href: "/chat" }] as const;

/** On top of the two ways to find dishes. Changing between them does not add to the history, so back leaves both */
export function FindBar({ current }: { current: (typeof WAYS)[number]["id"] }) {
  const { nav, find } = useMessages();
  return (
    <header className="top-bar">
      <BackButton fallback="/search" round />
      <nav className="switch" aria-label={find.ways}>
        {WAYS.map(({ id, href }) => (
          <Link key={id} href={href} replace aria-current={id === current ? "page" : undefined}>{nav[id]}</Link>
        ))}
      </nav>
    </header>
  );
}
