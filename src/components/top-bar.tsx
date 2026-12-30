import Link from "next/link";
import { getMessages } from "@/lib/i18n/server";
import { Icon } from "./icon";

/** On top of a screen, with the way back to the top screen */
export async function TopBar({ children }: { children: React.ReactNode }) {
  const { nav } = await getMessages();
  return (
    <header className="top-bar">
      <Link className="round" href="/search" aria-label={nav.home}><Icon name="arrow" size={24} /></Link>
      {children}
    </header>
  );
}
