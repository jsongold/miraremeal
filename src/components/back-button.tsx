"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMessages } from "@/lib/i18n/client";
import { Icon } from "./icon";

/** Goes back one screen, or to fallback if this screen was opened directly */
export function BackButton({ fallback }: { fallback: string }) {
  const router = useRouter();
  return (
    <Link className="back" href={fallback} onClick={(e) => {
      if (window.history.length <= 1) return;
      e.preventDefault();
      router.back();
    }}>
      <Icon name="back" />{useMessages().item.back}
    </Link>
  );
}
