"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** Opens the chat or the search panel over Search, for an address that asks for it. panel is null for any other */
export function OpenPanel({ search, panel }: { search: string; panel: string | null }) {
  const router = useRouter();
  const wanted = useRef<string | null>(null);
  useEffect(() => {
    // First Search takes the place of the address that asked, or closing the panel would open it again
    if (panel !== null) {
      wanted.current = panel;
      router.replace(search, { scroll: false });
    } else if (wanted.current !== null) {
      router.push(wanted.current, { scroll: false });
      wanted.current = null;
    }
  }, [router, search, panel]);
  return null;
}
