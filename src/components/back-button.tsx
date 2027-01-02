"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMessages } from "@/lib/i18n/client";
import { Icon } from "./icon";

/** Goes back one screen, or to fallback if this screen was opened directly */
export function BackButton({ fallback, round = false }: { fallback: string; /** Only the arrow */ round?: boolean }) {
  const router = useRouter();
  const m = useMessages().item;
  return (
    <Link className={round ? "round" : "back"} href={fallback} aria-label={round ? m.back : undefined} onClick={(e) => {
      if (window.history.length <= 1) return;
      e.preventDefault();
      router.back();
    }}>
      {round ? <Icon name="arrow" size={24} /> : <><Icon name="back" />{m.back}</>}
    </Link>
  );
}
