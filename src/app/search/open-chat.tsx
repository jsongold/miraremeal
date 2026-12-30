"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** Opens the chat over Search for an address that asks for it. chat is null for any other */
export function OpenChat({ search, chat }: { search: string; chat: string | null }) {
  const router = useRouter();
  const wanted = useRef<string | null>(null);
  useEffect(() => {
    // First Search takes the place of the address that asked, or closing the chat would open it again
    if (chat !== null) {
      wanted.current = chat;
      router.replace(search, { scroll: false });
    } else if (wanted.current !== null) {
      router.push(wanted.current, { scroll: false });
      wanted.current = null;
    }
  }, [router, search, chat]);
  return null;
}
