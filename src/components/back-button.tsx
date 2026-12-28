"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMessages } from "@/lib/i18n/client";
import { Icon } from "./icon";

/** 1つ前の画面に戻る。直接開いた画面なら、fallback へ行く */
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
